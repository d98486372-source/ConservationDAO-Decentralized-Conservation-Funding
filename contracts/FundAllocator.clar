(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INSUFFICIENT-FUNDS u101)
(define-constant ERR-INVALID-AMOUNT u102)
(define-constant ERR-INVALID-PROJECT-ID u103)
(define-constant ERR-INVALID-RECIPIENT u104)
(define-constant ERR-ALLOCATION-EXISTS u105)
(define-constant ERR-PROJECT-NOT-APPROVED u106)
(define-constant ERR-INVALID-TIMESTAMP u107)
(define-constant ERR-AUTHORITY-NOT-SET u108)
(define-constant ERR-INVALID-PERCENTAGE u109)
(define-constant ERR-MAX-ALLOCATIONS-EXCEEDED u110)
(define-constant ERR-INVALID-STATUS u111)
(define-constant ERR-INVALID-DESCRIPTION u112)
(define-constant ERR-INVALID-MILESTONE u113)
(define-constant ERR-RELEASE-NOT-ALLOWED u114)
(define-constant ERR-INVALID-RELEASE-AMOUNT u115)
(define-constant ERR-INVALID-VOTING-CONTRACT u116)
(define-constant ERR-INVALID-AUDIT-CONTRACT u117)
(define-constant ERR-TRANSFER-FAILED u118)
(define-constant ERR-INVALID-CURRENCY u119)
(define-constant ERR-INVALID-LOCATION u120)

(define-data-var total-funds uint u0)
(define-data-var max-allocations uint u100)
(define-data-var authority-contract (optional principal) none)
(define-data-var voting-contract (optional principal) none)
(define-data-var audit-contract (optional principal) none)
(define-data-var allocation-fee uint u500)

(define-map allocations
  uint
  {
    project-id: uint,
    amount: uint,
    recipient: principal,
    timestamp: uint,
    status: bool,
    description: (string-utf8 200),
    milestone: uint,
    released-amount: uint,
    currency: (string-utf8 10),
    location: (string-utf8 100)
  }
)

(define-map project-approvals
  uint
  bool
)

(define-map allocation-updates
  uint
  {
    update-amount: uint,
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-total-funds)
  (var-get total-funds)
)

(define-read-only (get-allocation (id uint))
  (map-get? allocations id)
)

(define-read-only (get-allocation-update (id uint))
  (map-get? allocation-updates id)
)

(define-read-only (is-project-approved (project-id uint))
  (default-to false (map-get? project-approvals project-id))
)

(define-private (validate-amount (amount uint))
  (if (> amount u0)
      (ok true)
      (err ERR-INVALID-AMOUNT))
)

(define-private (validate-project-id (id uint))
  (if (> id u0)
      (ok true)
      (err ERR-INVALID-PROJECT-ID))
)

(define-private (validate-recipient (recipient principal))
  (if (not (is-eq recipient tx-sender))
      (ok true)
      (err ERR-INVALID-RECIPIENT))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-description (desc (string-utf8 200)))
  (if (and (> (len desc) u0) (<= (len desc) u200))
      (ok true)
      (err ERR-INVALID-DESCRIPTION))
)

(define-private (validate-milestone (milestone uint))
  (if (> milestone u0)
      (ok true)
      (err ERR-INVALID-MILESTONE))
)

(define-private (validate-release-amount (amount uint) (total uint))
  (if (<= amount total)
      (ok true)
      (err ERR-INVALID-RELEASE-AMOUNT))
)

(define-private (validate-currency (cur (string-utf8 10)))
  (if (or (is-eq cur "STX") (is-eq cur "USD"))
      (ok true)
      (err ERR-INVALID-CURRENCY))
)

(define-private (validate-location (loc (string-utf8 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-LOCATION))
)

(define-private (is-authorized)
  (let ((auth (var-get authority-contract)))
    (match auth
      a (is-eq tx-sender a)
      false
    ))
)

(define-public (set-authority-contract (contract principal))
  (begin
    (asserts! (is-eq tx-sender contract-caller) (err ERR-NOT-AUTHORIZED))
    (var-set authority-contract (some contract))
    (ok true)
  )
)

(define-public (set-voting-contract (contract principal))
  (begin
    (asserts! (is-authorized) (err ERR-NOT-AUTHORIZED))
    (var-set voting-contract (some contract))
    (ok true)
  )
)

(define-public (set-audit-contract (contract principal))
  (begin
    (asserts! (is-authorized) (err ERR-NOT-AUTHORIZED))
    (var-set audit-contract (some contract))
    (ok true)
  )
)

(define-public (set-allocation-fee (fee uint))
  (begin
    (asserts! (is-authorized) (err ERR-NOT-AUTHORIZED))
    (var-set allocation-fee fee)
    (ok true)
  )
)

(define-public (receive-donation (amount uint))
  (begin
    (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
    (var-set total-funds (+ (var-get total-funds) amount))
    (print { event: "donation-received", amount: amount, donor: tx-sender })
    (ok true)
  )
)

(define-public (approve-project (project-id uint))
  (let ((voting (var-get voting-contract)))
    (match voting
      v (begin
          (asserts! (is-eq tx-sender v) (err ERR-NOT-AUTHORIZED))
          (map-set project-approvals project-id true)
          (ok true)
        )
      (err ERR-INVALID-VOTING-CONTRACT)
    ))
)

(define-public (allocate-funds
  (project-id uint)
  (amount uint)
  (recipient principal)
  (description (string-utf8 200))
  (milestone uint)
  (currency (string-utf8 10))
  (location (string-utf8 100))
)
  (let (
    (next-id (+ (len (map-keys allocations)) u1))
    (auth (var-get authority-contract))
  )
    (asserts! (is-some auth) (err ERR-AUTHORITY-NOT-SET))
    (asserts! (is-authorized) (err ERR-NOT-AUTHORIZED))
    (try! (validate-project-id project-id))
    (try! (validate-amount amount))
    (try! (validate-recipient recipient))
    (try! (validate-description description))
    (try! (validate-milestone milestone))
    (try! (validate-currency currency))
    (try! (validate-location location))
    (asserts! (<= amount (var-get total-funds)) (err ERR-INSUFFICIENT-FUNDS))
    (asserts! (is-project-approved project-id) (err ERR-PROJECT-NOT-APPROVED))
    (asserts! (is-none (map-get? allocations next-id)) (err ERR-ALLOCATION-EXISTS))
    (try! (stx-transfer? (var-get allocation-fee) (as-contract tx-sender) recipient))
    (map-set allocations next-id
      {
        project-id: project-id,
        amount: amount,
        recipient: recipient,
        timestamp: block-height,
        status: true,
        description: description,
        milestone: milestone,
        released-amount: u0,
        currency: currency,
        location: location
      }
    )
    (var-set total-funds (- (var-get total-funds) amount))
    (print { event: "funds-allocated", id: next-id, project-id: project-id, amount: amount })
    (ok next-id)
  )
)

(define-public (release-milestone-funds (allocation-id uint) (release-amount uint))
  (let ((allocation (map-get? allocations allocation-id)))
    (match allocation
      a (let ((audit (var-get audit-contract)))
          (match audit
            aud (begin
                  (asserts! (is-eq tx-sender aud) (err ERR-NOT-AUTHORIZED))
                  (try! (validate-release-amount release-amount (get amount a)))
                  (try! (as-contract (stx-transfer? release-amount tx-sender (get recipient a))))
                  (map-set allocations allocation-id
                    (merge a { released-amount: (+ (get released-amount a) release-amount) })
                  )
                  (if (>= (+ (get released-amount a) release-amount) (get amount a))
                      (map-set allocations allocation-id (merge a { status: false }))
                      false
                  )
                  (print { event: "milestone-released", id: allocation-id, amount: release-amount })
                  (ok true)
                )
            (err ERR-INVALID-AUDIT-CONTRACT)
          ))
      (err ERR-INVALID-PROJECT-ID)
    ))
)

(define-public (update-allocation-amount (allocation-id uint) (new-amount uint))
  (let ((allocation (map-get? allocations allocation-id)))
    (match allocation
      a (begin
          (asserts! (is-authorized) (err ERR-NOT-AUTHORIZED))
          (try! (validate-amount new-amount))
          (asserts! (<= new-amount (var-get total-funds)) (err ERR-INSUFFICIENT-FUNDS))
          (map-set allocations allocation-id
            (merge a { amount: new-amount, timestamp: block-height })
          )
          (map-set allocation-updates allocation-id
            {
              update-amount: new-amount,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "allocation-updated", id: allocation-id, new-amount: new-amount })
          (ok true)
        )
      (err ERR-INVALID-PROJECT-ID)
    ))
)