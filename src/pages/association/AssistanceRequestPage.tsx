import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle } from 'lucide-react'
import { DashboardNavbar } from '../../components/layout/DashboardNavbar'
import { Button } from '../../components/ui/Button'
import { getActivePrograms, subscribeProgramStorage } from '../../services/programStorage'
import { submitAssociationAssistanceRequest } from '../../services/decisionStorage'
import { getAssociationDetails, getAssociationMembers } from '../../services/memberStorage'
import type { AssistanceProgram } from '../../data/programsMockData'
import { useAuth } from '../../context/useAuth'
import { buildChanges, logAuditEvent } from '../../services/auditStorage'
import { useAssociationDisplayUser } from '../../hooks/useAssociationDisplayUser'

export default function AssistanceRequestPage() {
  const { user, profile } = useAuth()
  const displayUser = useAssociationDisplayUser()
  const associationName = profile?.associationName ?? getAssociationDetails().name

  const [programs, setPrograms] = useState<AssistanceProgram[]>(() => getActivePrograms())
  const [submitted, setSubmitted] = useState(false)
  const [program, setProgram] = useState('')

  useEffect(() => subscribeProgramStorage(() => setPrograms(getActivePrograms())), [])
  const activeMemberCount = getAssociationMembers(associationName).filter(
    (member) => member.membershipStatus === 'ACTIVE',
  ).length
  const [purpose, setPurpose] = useState('')
  const [requestedAssistance, setRequestedAssistance] = useState('')
  const [supportingInfo, setSupportingInfo] = useState('')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const requestId = `REQ-${crypto.randomUUID()}`
    const submittedRequest = submitAssociationAssistanceRequest({
      id: requestId,
      association: associationName,
      program,
      memberCount: activeMemberCount,
      purpose,
      requestedAssistance,
      supportingInfo,
      submittedBy: displayUser.name,
      contactNumber: profile?.contactNumber,
      email: profile?.email ?? user?.email,
      documents: [],
    })
    logAuditEvent({
      user: displayUser.name,
      userEmail: profile?.email ?? user?.email,
      action: 'Assistance Request',
      actionColor: 'blue',
      description: `${associationName} submitted ${program} for barangay staff review.`,
      entityType: 'assistance_request',
      entityId: submittedRequest.id,
      changes: buildChanges([
        { key: 'status', label: 'Status', oldValue: '—', newValue: 'PENDING' },
        { key: 'program', label: 'Program', oldValue: '—', newValue: program },
      ]),
    })
    setSubmitted(true)
    setProgram('')
    setPurpose('')
    setRequestedAssistance('')
    setSupportingInfo('')
  }

  return (
    <>
      <DashboardNavbar
        title="Submit Assistance Request"
        searchPlaceholder="Search programs..."
        userName={displayUser.name}
        userInitials={displayUser.initials}
        notificationsPath="/association/notifications"
      />
      <main className="flex-1 overflow-y-auto p-4 sm:p-5 md:p-6">
        <div className="mx-auto max-w-2xl rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
          {submitted ? (
            <div className="py-8 text-center">
              <CheckCircle className="mx-auto mb-4 h-12 w-12 text-green-600" />
              <h2 className="text-lg font-bold text-gray-900">Your request has been submitted successfully.</h2>
              <p className="mt-2 text-sm text-gray-500">
                Barangay staff can now review this request. Track it under Request Status.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link
                  to="/association/request-status"
                  className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark"
                >
                  View Request Status
                </Link>
                <Button variant="outline" onClick={() => setSubmitted(false)}>
                  Submit Another Request
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-gray-500">Select Program</label>
                <select
                  required
                  value={program}
                  onChange={(e) => setProgram(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="">Choose a program...</option>
                  {programs.map((p) => (
                    <option key={p.id} value={p.name}>{p.name}</option>
                  ))}
                </select>
              </div>

              <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
                <p className="text-xs font-semibold uppercase text-gray-600">Registered active members</p>
                <p className="mt-1 text-sm font-bold text-gray-900">
                  {activeMemberCount} {activeMemberCount === 1 ? 'member' : 'members'}
                </p>
                <p className="mt-1 text-xs text-gray-600">
                  This count is calculated from the active registered member roster and cannot be edited in a request.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-gray-500">Purpose / Reason</label>
                <textarea
                  required
                  rows={3}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="Describe the purpose and reason for this request..."
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-gray-500">Requested Assistance</label>
                <input
                  required
                  value={requestedAssistance}
                  onChange={(e) => setRequestedAssistance(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="e.g. 25 food packs, 50 bags fertilizer"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-gray-500">Supporting Information</label>
                <textarea
                  rows={3}
                  value={supportingInfo}
                  onChange={(e) => setSupportingInfo(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="Additional documents or context supporting this request..."
                />
              </div>

              <Button type="submit" className="w-full">Submit Request</Button>
            </form>
          )}
        </div>
      </main>
    </>
  )
}
