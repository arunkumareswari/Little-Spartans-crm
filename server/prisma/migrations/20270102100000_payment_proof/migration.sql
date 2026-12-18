-- A payment proof (UPI screenshot, cheque scan) kept in the file store; the row holds its key.
ALTER TABLE "payments" ADD COLUMN "proof_key" TEXT;
