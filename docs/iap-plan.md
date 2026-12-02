# In-app purchase plan

Superseded by [accountant.md](accountant.md). lettered runs its own billing (StoreKit 2, Apple's server notifications, and a database ledger with eight checkers) instead of using RevenueCat. That document has the design, the tests and the connection steps.

Still true: one subscription, `lettered_monthly`, $7.99 a month. Apple takes 15% under the Small Business Program, 30% otherwise. Deleting an account does not cancel the subscription (the confirmation says so).
