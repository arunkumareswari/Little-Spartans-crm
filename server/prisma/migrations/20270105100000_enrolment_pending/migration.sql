-- An enrolment can wait for its first payment: it holds the seat but is not on class lists until activated.
ALTER TYPE "EnrolmentStatus" ADD VALUE 'PENDING';
