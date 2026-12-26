from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mcp.server.transport_security import TransportSecuritySettings

from app.config import get_settings
from app.db import get_store
from app.gateway_client import GatewayError, get_gateway_client
from app.graph import get_runner
from app.mcp_server import create_mcp_server
from app.policy import PolicyDeniedError
from app.schemas import (
    CreateRunRequest,
    HealthResponse,
    RequestContext,
    ResumeRunRequest,
    RunResponse,
)
from app.tools.read import mask_customer_view


class _MCPMountProxy:
    """ASGI proxy allowing clean MCP session manager restarts across TestClient lifespans."""

    def __init__(self) -> None:
        self.app: Any = None

    async def __call__(self, scope: Any, receive: Any, send: Any) -> None:
        if self.app is None:
            response = JSONResponse(
                status_code=503, content={"error": "MCP session manager not started."}
            )
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)


def create_app() -> FastAPI:
    settings = get_settings()
    mcp_proxy = _MCPMountProxy()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        server = create_mcp_server()
        mcp_http_app = server.streamable_http_app(
            streamable_http_path="/",
            stateless_http=True,
            json_response=True,
            transport_security=TransportSecuritySettings(
                enable_dns_rebinding_protection=False,
            ),
        )
        mcp_proxy.app = mcp_http_app
        async with server.session_manager.run():
            yield
        await get_gateway_client().aclose()
        mcp_proxy.app = None

    app = FastAPI(
        title="SetuKavach Ops Agent",
        version="0.1.0",
        description=(
            "Multi-tenant B2B Fintech & D2C Order/Refund Ops Agent powered by LangGraph HITL, "
            "MCP streamable-http, and DPDP Gateway."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(PolicyDeniedError)
    async def _policy_denied_handler(_request: Request, exc: PolicyDeniedError) -> JSONResponse:
        return JSONResponse(
            status_code=403,
            content={
                "error": {
                    "type": "policy_denied",
                    "message": exc.message,
                    "details": exc.details,
                }
            },
        )

    @app.exception_handler(GatewayError)
    async def _gateway_error_handler(_request: Request, exc: GatewayError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "type": exc.error_type,
                    "message": exc.message,
                    "details": exc.details,
                }
            },
        )

    def get_request_context(
        x_tenant_id: str | None = Header(default=None, alias="X-Tenant-Id"),
        x_user_id: str | None = Header(default=None, alias="X-User-Id"),
        x_user_role: str | None = Header(default=None, alias="X-User-Role"),
        x_request_id: str | None = Header(default=None, alias="X-Request-Id"),
    ) -> RequestContext:
        role = (x_user_role or "agent").strip().lower()
        if role not in {"agent", "approver"}:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid X-User-Role '{role}'. Must be 'agent' or 'approver'.",
            )
        return RequestContext(
            tenant_id=x_tenant_id or get_settings().default_tenant_id,
            tenant_id_explicit=x_tenant_id is not None,
            user_id=x_user_id or f"demo-{role}",
            role=role,  # type: ignore[arg-type]
            request_id=x_request_id or f"req_{uuid.uuid4().hex[:12]}",
        )

    def resolve_tenant_id(ctx: RequestContext, explicit_tenant_id: str | None) -> str:
        # Enforce strict tenant consistency whenever X-Tenant-Id was explicitly supplied,
        # including when it equals the default Org A UUID.
        if ctx.tenant_id_explicit and explicit_tenant_id and explicit_tenant_id != ctx.tenant_id:
            raise HTTPException(
                status_code=403,
                detail="Tenant mismatch between X-Tenant-Id header and request parameter.",
            )
        return explicit_tenant_id or ctx.tenant_id

    @app.get("/healthz", response_model=HealthResponse)
    async def healthz() -> HealthResponse:
        gateway_status = "ok"
        try:
            await get_gateway_client().healthz()
        except Exception:
            gateway_status = "error"

        store = get_store()
        overall = "ok" if gateway_status == "ok" else "degraded"
        return HealthResponse(
            status=overall,  # type: ignore[arg-type]
            gateway=gateway_status,  # type: ignore[arg-type]
            db=store.backend_name,  # type: ignore[arg-type]
            mcp="mounted",
        )

    @app.get("/v1/tickets")
    async def list_tickets_endpoint(
        tenant_id: str | None = Query(default=None),
        status: str | None = Query(default=None),
        ctx: RequestContext = Depends(get_request_context),
    ) -> dict[str, Any]:
        resolved_tenant = resolve_tenant_id(ctx, tenant_id)
        tickets = get_store().list_tickets(resolved_tenant, status=status)
        return {"tickets": tickets}

    @app.get("/v1/tickets/{ticket_id}")
    async def get_ticket_endpoint(
        ticket_id: str,
        tenant_id: str | None = Query(default=None),
        ctx: RequestContext = Depends(get_request_context),
    ) -> dict[str, Any]:
        resolved_tenant = resolve_tenant_id(ctx, tenant_id)
        store = get_store()
        ticket = store.get_ticket(resolved_tenant, ticket_id)
        if ticket is None:
            raise HTTPException(status_code=404, detail=f"Ticket '{ticket_id}' not found.")
        order = store.get_order(resolved_tenant, ticket["order_id"])
        customer = store.get_customer(resolved_tenant, ticket["customer_id"])
        return {
            "ticket": ticket,
            "order": order,
            "customer": mask_customer_view(customer) if customer else None,
        }

    @app.post("/v1/runs", response_model=RunResponse)
    async def create_run_endpoint(
        body: CreateRunRequest,
        ctx: RequestContext = Depends(get_request_context),
    ) -> RunResponse:
        resolved_tenant = resolve_tenant_id(ctx, body.tenant_id)
        try:
            return await get_runner().start_run(
                tenant_id=resolved_tenant,
                ticket_id=body.ticket_id,
                user_id=ctx.user_id,
                role=ctx.role,
                request_id=ctx.request_id,
                user_message=body.user_message,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.get("/v1/runs")
    async def list_runs_endpoint(
        tenant_id: str | None = Query(default=None),
        ctx: RequestContext = Depends(get_request_context),
    ) -> dict[str, Any]:
        resolved_tenant = resolve_tenant_id(ctx, tenant_id)
        runs = get_runner().list_runs(tenant_id=resolved_tenant)
        return {"runs": [r.model_dump() for r in runs]}

    @app.get("/v1/runs/{run_id}", response_model=RunResponse)
    async def get_run_endpoint(
        run_id: str,
        tenant_id: str | None = Query(default=None),
        ctx: RequestContext = Depends(get_request_context),
    ) -> RunResponse:
        resolved_tenant = resolve_tenant_id(ctx, tenant_id)
        run = get_runner().get_run(tenant_id=resolved_tenant, run_id=run_id)
        if run is None:
            raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found.")
        return run

    @app.post("/v1/runs/{run_id}/resume", response_model=RunResponse)
    async def resume_run_endpoint(
        run_id: str,
        body: ResumeRunRequest,
        tenant_id: str | None = Query(default=None),
        ctx: RequestContext = Depends(get_request_context),
    ) -> RunResponse:
        resolved_tenant = resolve_tenant_id(ctx, body.tenant_id or tenant_id)
        try:
            return await get_runner().resume_run(
                tenant_id=resolved_tenant,
                run_id=run_id,
                decision=body.decision,
                user_id=ctx.user_id,
                role=ctx.role,
                comment=body.comment,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @app.get("/v1/evals/latest")
    async def get_latest_evals() -> dict[str, Any]:
        report_path = get_settings().eval_report_path
        if not report_path.exists():
            raise HTTPException(
                status_code=404,
                detail=f"Eval report not found at {report_path}",
            )
        try:
            return json.loads(report_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to read eval report: {exc}",
            ) from exc

    # Mount real MCP streamable-http server at /mcp
    app.mount("/mcp", mcp_proxy)

    return app


app = create_app()
