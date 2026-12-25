/** Path ids that belong to no record in a database whose only record has the id 1. */
export const unknownIds = [
  "999",
  "0",
  "-1",
  "1.5",
  "1e0",
  "0x1",
  "%201",
  "abc",
  // Larger than Prisma's 32-bit Int, and than a safe integer.
  "2147483648",
  "99999999999999999999",
];
