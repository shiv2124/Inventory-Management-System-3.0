# Spark checkout status

The current atomic checkout is validated by Firestore Rules. Its sale proof
supports eight product lines and its allocation proof supports eight layers
per line. The 50-line and expanded allocation rule experiments exceeded
Firestore's expression budget in the emulator. These experiments were not
published. Raising the numeric limits alone is unsafe.

PR, PO and GRN retain the 200-line rules, and supplier product assignments
retain the 2,000-product rule.

## Options for larger receipts

An independently hosted trusted checkout service can validate Firebase ID
tokens and store permissions, then run the existing Admin SDK checkout.
It needs secure server credentials and hosting. Firebase Cloud Functions
deployment requires a billing-enabled project.

For a client-only Spark design, a separate reservation protocol needs to be
implemented and tested. Each bounded transaction would reserve stock for one
part of a bill. A durable bill record would track progress and prevent
duplicate reservations. A final step would confirm payment and issue one
receipt only after all reservations succeed. Interrupted bills would need
resume and release operations, with authorization and idempotency checks.
Reports, register closing and stock availability would need to account for
pending reservations. This protocol is not implemented.

Keep the current rules until the replacement passes both valid and hostile
write tests, concurrent cashier tests, interruption recovery and tenant
isolation tests. The application currently stops oversized checkout before
any sale is written.
