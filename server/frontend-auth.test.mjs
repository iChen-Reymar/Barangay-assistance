import assert from 'node:assert/strict'
import test from 'node:test'

class MemoryStorage {
  values = new Map()
  getItem(key) { return this.values.get(key) ?? null }
  setItem(key, value) { this.values.set(key, String(value)) }
  removeItem(key) { this.values.delete(key) }
}

globalThis.window = {
  dispatchEvent() {},
  addEventListener() {},
  removeEventListener() {},
}
globalThis.localStorage = new MemoryStorage()
globalThis.sessionStorage = new MemoryStorage()

const persistence = await import('../src/services/sessionPersistence.ts')
const recovery = await import('../src/services/passwordRecovery.ts')
const workflow = await import('../src/services/assistanceWorkflow.ts')
const eligibility = await import('../src/services/assistanceListEligibility.ts')
const associationNotifications = await import('../src/services/associationNotificationStorage.ts')
const housingCondition = await import('../src/utils/housingCondition.ts')
const syncRetryPolicy = await import('../src/services/syncRetryPolicy.ts')
const aidRecords = await import('../src/services/aidRecordStorage.ts')
const contactNumber = await import('../src/utils/contactNumber.ts')
const authClaims = await import('../src/services/authClaims.ts')
const age = await import('../src/utils/age.ts')

test('non-remembered Supabase sessions stay in session storage', () => {
  persistence.setRememberSession(false)
  persistence.supabaseSessionStorage.setItem('supabase-token', 'session-value')
  assert.equal(sessionStorage.getItem('supabase-token'), 'session-value')
  assert.equal(localStorage.getItem('supabase-token'), null)
})

test('remembered Supabase sessions use local storage and remove session copies', () => {
  sessionStorage.setItem('supabase-token', 'old-value')
  persistence.setRememberSession(true)
  persistence.supabaseSessionStorage.setItem('supabase-token', 'remembered-value')
  assert.equal(localStorage.getItem('supabase-token'), 'remembered-value')
  assert.equal(sessionStorage.getItem('supabase-token'), null)
})

test('removing an auth session clears both storage locations', () => {
  localStorage.setItem('supabase-token', 'one')
  sessionStorage.setItem('supabase-token', 'two')
  persistence.supabaseSessionStorage.removeItem('supabase-token')
  assert.equal(localStorage.getItem('supabase-token'), null)
  assert.equal(sessionStorage.getItem('supabase-token'), null)
})

test('password recovery rejects internal addresses and weak passwords', () => {
  assert.match(recovery.recoveryEmailError('rico@buruun.local'), /cannot receive email/)
  assert.equal(recovery.recoveryEmailError('resident@example.com'), '')
  assert.match(recovery.newPasswordError('123', '123'), /8 characters/)
  assert.match(recovery.newPasswordError('long-password', 'different-password'), /do not match/)
  assert.equal(recovery.newPasswordError('long-password', 'long-password'), '')
})

test('synchronization retries only transient failures', () => {
  assert.equal(syncRetryPolicy.shouldRetrySynchronization(undefined), true)
  assert.equal(syncRetryPolicy.shouldRetrySynchronization(408), true)
  assert.equal(syncRetryPolicy.shouldRetrySynchronization(429), true)
  assert.equal(syncRetryPolicy.shouldRetrySynchronization(503), true)
  assert.equal(syncRetryPolicy.shouldRetrySynchronization(400), false)
  assert.equal(syncRetryPolicy.shouldRetrySynchronization(401), false)
  assert.equal(syncRetryPolicy.shouldRetrySynchronization(403), false)
  assert.equal(syncRetryPolicy.shouldRetrySynchronization(404), false)
})

test('bulk aid records create one history row per member and skip duplicates', () => {
  localStorage.removeItem('barangay_aid_records')
  const base = {
    associationName: 'ERPAT',
    program: 'Rice Assistance',
    dateReceived: '2026-11-15',
    quantity: '1 sack',
    comments: '',
    submittedBy: 'Association Head',
  }
  const first = aidRecords.submitAidRecords([
    { ...base, memberId: 'member-1', memberName: 'Member One' },
    { ...base, memberId: 'member-2', memberName: 'Member Two' },
  ])
  assert.equal(first.records.length, 2)
  assert.equal(first.skipped.length, 0)

  const repeated = aidRecords.submitAidRecords([
    { ...base, memberId: 'member-1', memberName: 'Member One' },
  ])
  assert.equal(repeated.records.length, 0)
  assert.equal(repeated.skipped.length, 1)
  assert.equal(aidRecords.getAidRecords('ERPAT').length, 2)
})

test('contact numbers reject letters and enforce a reasonable digit length', () => {
  assert.equal(contactNumber.sanitizeContactNumber('09ab17-123 4567'), '09171234567')
  assert.equal(contactNumber.sanitizeContactNumber('12345678901234567890'), '123456789012345')
  assert.equal(contactNumber.isValidContactNumber('09171234567'), true)
  assert.equal(contactNumber.isValidContactNumber('12345'), false)
  assert.equal(contactNumber.isValidContactNumber('0917ABC4567'), false)
})

test('login fast path accepts only complete trusted app metadata', () => {
  assert.deepEqual(authClaims.trustedAuthClaims({
    barangay_role: 'association',
    barangay_status: 'approved',
    barangay_full_name: 'Association Head',
    barangay_association_name: 'ERPAT',
  }), {
    role: 'association',
    status: 'approved',
    fullName: 'Association Head',
    associationName: 'ERPAT',
  })
  assert.equal(authClaims.trustedAuthClaims({
    role: 'admin',
    status: 'approved',
    full_name: 'Untrusted metadata',
  }), null)
})

test('legacy temporary housing values normalize to renter', () => {
  assert.equal(housingCondition.normalizeHousingCondition('Temporary'), 'Renter')
  assert.equal(housingCondition.normalizeHousingCondition('Temporary/Salvaged'), 'Renter')
  assert.equal(housingCondition.normalizeHousingCondition('Concrete'), 'Concrete')
})

test('birthdate determines age and senior citizen status', () => {
  const beforeBirthday = new Date(2026, 11, 4)
  assert.equal(age.ageFromBirthDate('1966-12-05', beforeBirthday), 59)
  assert.equal(age.ageFromBirthDate('1966-12-04', beforeBirthday), 60)
  assert.equal(age.isSeniorAge(59), false)
  assert.equal(age.isSeniorAge(60), true)
  assert.equal(age.ageFromBirthDate('2027-01-01', beforeBirthday), null)
})

test('final list generation requires the persisted Staff-review transition', () => {
  assert.match(workflow.listGenerationTransitionError('PENDING'), /enter Staff review/)
  assert.equal(workflow.listGenerationTransitionError('UNDER REVIEW'), null)
  assert.match(workflow.listGenerationTransitionError('APPROVED'), /finalized/i)
})

test('assistance lists retain only linked members with complete verified assessments', () => {
  const baseMember = {
    name: 'RUPERTO GILLO',
    associationName: 'ERPAT',
  }
  const members = [
    { ...baseMember, id: 'ruperto' },
    { ...baseMember, id: 'pending', name: 'PENDING MEMBER' },
    { ...baseMember, id: 'unlinked', name: 'UNLINKED MEMBER' },
    { ...baseMember, id: 'incomplete', name: 'INCOMPLETE MEMBER' },
  ]
  const completeAssessment = {
    association: 'ERPAT',
    familySize: 3,
    monthlyIncome: 5000,
    workingHouseholdMembers: 1,
    age: 61,
    employmentStatus: 'Self-Employed',
    housingCondition: 'Renter',
    verification: 'VERIFIED',
  }
  const assessments = [
    { ...completeAssessment, id: 'beneficiary-1', memberId: 'ruperto' },
    { ...completeAssessment, id: 'beneficiary-2', memberId: 'pending', verification: 'PENDING' },
    { ...completeAssessment, id: 'beneficiary-3', memberId: 'different-member' },
    { ...completeAssessment, id: 'beneficiary-4', memberId: 'incomplete', housingCondition: '' },
  ]

  const eligible = eligibility.verifiedMembersForAssistance(members, assessments, 'ERPAT')
  assert.deepEqual(eligible.map((member) => member.id), ['ruperto'])
  const excluded = eligibility.membersWithoutCompleteStaffAssessment(members, assessments, 'ERPAT')
  assert.deepEqual(excluded.map((member) => member.id), ['pending', 'unlinked', 'incomplete'])

  const generated = eligibility.generatedRowsForVerifiedMembers([
    { beneficiaryId: 'ruperto', requestId: 'request-1' },
    { beneficiaryId: 'unlinked', requestId: 'request-1' },
    { beneficiaryId: 'ruperto', requestId: 'old-request' },
  ], 'request-1', new Set(eligible.map((member) => member.id)))
  assert.deepEqual(generated, [{ beneficiaryId: 'ruperto', requestId: 'request-1' }])
})

test('a new request can retain and rescore the same member independently', () => {
  const requestA = {
    id: 'request-a:member-1',
    requestId: 'request-a',
    beneficiaryId: 'member-1',
    score: 70,
  }
  const requestB = {
    id: 'request-b:member-1',
    requestId: 'request-b',
    beneficiaryId: 'member-1',
    score: 82,
  }

  const combined = eligibility.replaceGeneratedRowsForRequest([requestA], [requestB], 'request-b')
  assert.deepEqual(combined, [requestB, requestA])
})

test('regenerating one request replaces only that request rows', () => {
  const oldRequestA = { id: 'request-a:member-1', requestId: 'request-a', score: 70 }
  const requestB = { id: 'request-b:member-1', requestId: 'request-b', score: 82 }
  const newRequestA = { id: 'request-a:member-1', requestId: 'request-a', score: 91 }

  const combined = eligibility.replaceGeneratedRowsForRequest(
    [oldRequestA, requestB],
    [newRequestA],
    'request-a',
  )
  assert.deepEqual(combined, [newRequestA, requestB])
})

test('excluded-member warnings are association scoped and updated per request', () => {
  localStorage.removeItem('barangay_association_notifications')
  associationNotifications.notifyMembersExcluded({
    associationName: 'ERPAT',
    requestId: 'asst-1',
    memberNames: ['PENDING MEMBER', 'INCOMPLETE MEMBER'],
  })
  associationNotifications.notifyMembersExcluded({
    associationName: 'ERPAT',
    requestId: 'asst-1',
    memberNames: ['PENDING MEMBER'],
  })

  const erpat = associationNotifications.getAssociationNotifications('ERPAT')
  assert.equal(erpat.length, 1)
  assert.equal(erpat[0].event, 'members_excluded')
  assert.deepEqual(erpat[0].memberNames, ['PENDING MEMBER'])
  assert.match(erpat[0].reason, /Member Qualification Data/)
  assert.deepEqual(associationNotifications.getAssociationNotifications('OTHER ASSOCIATION'), [])
})
