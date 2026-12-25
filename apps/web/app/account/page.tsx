'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  Building2,
  Check,
  Mail,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import { M3SegmentedGroup } from '@/components/m3/ExpressiveControls'
import { PageIntro } from '@/components/PageIntro'
import { StatusBadge } from '@/components/StatusBadge'
import { TechnicalDetails } from '@/components/TechnicalDetails'
import { DEMO_PROFILES } from '@/lib/tenants'
import { loadTeam, saveTeam, type TeamMember } from '@/lib/tenant-workspace'

const PERMISSION_MATRIX = [
  { label: 'View company tickets and activity log', agent: true, approver: true },
  { label: 'Run Privacy Sandbox and redact messages', agent: true, approver: true },
  { label: 'Analyze tickets and draft customer replies', agent: true, approver: true },
  { label: 'Approve or reject refunds and UPI changes', agent: false, approver: true },
  { label: 'Invite teammates and manage access roles', agent: false, approver: true },
  { label: 'Create or revoke API keys', agent: false, approver: true },
]

export default function AccountPage() {
  const { profile, setProfileById } = useDemo()
  const [members, setMembers] = useState<TeamMember[]>([])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteName, setInviteName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'agent' | 'approver'>('agent')
  const [feedback, setFeedback] = useState<string | null>(null)

  useEffect(() => {
    setMembers(loadTeam())
  }, [])

  const tenantMembers = useMemo(
    () => members.filter((m) => m.tenantId === profile.tenantId),
    [members, profile.tenantId]
  )

  const persist = (next: TeamMember[]) => {
    setMembers(next)
    saveTeam(next)
  }

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = inviteName.trim()
    const cleanEmail = inviteEmail.trim()
    if (!cleanName || !cleanEmail) return

    const created: TeamMember = {
      id: `mem_${Date.now()}`,
      tenantId: profile.tenantId,
      name: cleanName,
      email: cleanEmail,
      role: inviteRole,
      status: 'invited',
      lastActive: 'Invite sent',
    }
    persist([created, ...members])
    setInviteName('')
    setInviteEmail('')
    setInviteRole('agent')
    setInviteOpen(false)
    setFeedback(`Added ${cleanName} to ${profile.tenantName} (demo mode — saved in your browser).`)
    window.setTimeout(() => setFeedback(null), 3200)
  }

  const handleRoleChange = (id: string, role: 'agent' | 'approver') => {
    persist(members.map((m) => (m.id === id ? { ...m, role } : m)))
  }

  const handleRemove = (id: string) => {
    persist(members.filter((m) => m.id !== id))
  }

  return (
    <div className="space-y-8 animate-enter">
      <PageIntro
        title="Account & Team"
        description={`Manage who has access to ${profile.tenantName}, compare what each role can do, and switch between demo accounts.`}
        action={
          <button
            type="button"
            onClick={() => setInviteOpen((v) => !v)}
            className="m3-morph-btn inline-flex items-center gap-1.5 bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Invite teammate
          </button>
        }
      />

      {feedback && (
        <div className="flex items-center gap-2 rounded-2xl bg-[var(--md-success-container)] px-4 py-3 text-xs font-medium text-[var(--md-on-success-container)]">
          <Check className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Active Profile & Quick Switch */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                {profile.isIsolationTenant ? (
                  <Building2 className="h-6 w-6" />
                ) : profile.role === 'approver' ? (
                  <UserCheck className="h-6 w-6" />
                ) : (
                  <User className="h-6 w-6" />
                )}
              </div>
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {profile.tenantName}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">{profile.userEmail}</p>
              </div>
            </div>

            <StatusBadge
              tone={profile.role === 'approver' ? 'teal' : 'zinc'}
              icon={<ShieldCheck className="h-3.5 w-3.5" />}
            >
              {profile.roleLabel}
            </StatusBadge>
          </div>

          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            {profile.description}
          </p>

          <TechnicalDetails label="Technical details (session headers)">
            <div className="space-y-1 font-mono text-[11px]">
              <div>tenant_id: {profile.tenantId}</div>
              <div>user_id: {profile.userId}</div>
              <div>role: {profile.role}</div>
              <div>auth_mode: demo_header_switcher</div>
            </div>
          </TechnicalDetails>
        </section>

        <section className="rounded-3xl bg-[var(--md-surface-container-low)] p-6 lg:col-span-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Switch demo account
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Jump between roles and companies to verify data stays separated.
          </p>
          <div className="space-y-2 pt-1">
            {DEMO_PROFILES.map((item) => {
              const active = item.id === profile.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setProfileById(item.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-2xl px-4 py-3 text-left text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--md-surface-container-high)]'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {active && <Check className="h-4 w-4 shrink-0" />}
                </button>
              )
            })}
          </div>
        </section>
      </div>

      {/* Invite Form */}
      {inviteOpen && (
        <form
          onSubmit={handleInvite}
          className="rounded-3xl border border-[var(--accent-border)] bg-[var(--md-surface-container-low)] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Add a teammate to {profile.tenantName}
            </h2>
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-high)]"
              aria-label="Close invite form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Full name"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
            />
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="name@company.com"
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <M3SegmentedGroup
              ariaLabel="Teammate role"
              value={inviteRole}
              onChange={setInviteRole}
              options={[
                { value: 'agent', label: 'Support agent' },
                { value: 'approver', label: 'Manager' },
              ]}
            />
            <button
              type="submit"
              className="m3-morph-btn inline-flex items-center gap-1.5 bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
            >
              <Mail className="h-3.5 w-3.5" />
              Save invite
            </button>
          </div>
        </form>
      )}

      {/* Team Members Table */}
      <section className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Team members ({tenantMembers.length})
          </h2>
          <span className="text-xs text-[var(--text-secondary)]">
            Demo list saved in your browser
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--md-surface-container-low)] font-medium text-[var(--text-secondary)]">
              <tr>
                <th className="px-6 py-3">Member</th>
                <th className="px-6 py-3">Role</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3">Last seen</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {tenantMembers.map((member) => (
                <tr key={member.id} className="hover:bg-[var(--md-surface-container-low)]/60">
                  <td className="px-6 py-3.5">
                    <div className="font-semibold text-[var(--text-primary)]">{member.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{member.email}</div>
                  </td>
                  <td className="px-6 py-3.5">
                    <select
                      aria-label={`Role for ${member.name}`}
                      value={member.role}
                      onChange={(e) =>
                        handleRoleChange(member.id, e.target.value as 'agent' | 'approver')
                      }
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--md-surface-container-low)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    >
                      <option value="agent">Support agent</option>
                      <option value="approver">Manager</option>
                    </select>
                  </td>
                  <td className="px-6 py-3.5">
                    <StatusBadge tone={member.status === 'active' ? 'emerald' : 'amber'}>
                      {member.status === 'active' ? 'Active' : 'Invited'}
                    </StatusBadge>
                  </td>
                  <td className="px-6 py-3.5 text-[var(--text-secondary)]">{member.lastActive}</td>
                  <td className="px-6 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemove(member.id)}
                      className="rounded-full p-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--md-error-container)] hover:text-[var(--md-on-error-container)]"
                      aria-label={`Remove ${member.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Role Permissions Matrix */}
      <section className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="border-b border-[var(--border-subtle)] px-6 py-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            What each role can do
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--md-surface-container-low)] font-medium text-[var(--text-secondary)]">
              <tr>
                <th className="px-6 py-3">Action</th>
                <th className="px-6 py-3">Support agent</th>
                <th className="px-6 py-3">Manager</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.label}>
                  <td className="px-6 py-3 text-[var(--text-primary)]">{row.label}</td>
                  <td className="px-6 py-3">
                    {row.agent ? (
                      <StatusBadge tone="emerald" icon={<Check className="h-3 w-3" />}>
                        Allowed
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="zinc" icon={<X className="h-3 w-3" />}>
                        Restricted
                      </StatusBadge>
                    )}
                  </td>
                  <td className="px-6 py-3">
                    <StatusBadge tone="emerald" icon={<Check className="h-3 w-3" />}>
                      Allowed
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
