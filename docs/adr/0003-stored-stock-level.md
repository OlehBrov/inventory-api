# Store the stock level next to immutable Movements

Movements are never changed or deleted, and each Product also stores its current stock level. Recording a Movement and changing the stock level happen in one transaction. An Issue subtracts with a single conditional update ("subtract if there is enough"), so two simultaneous Issues cannot both take the last piece. A `CHECK` constraint in the database additionally forbids a negative stock level. Do not split the update into a read and a later write: that brings the race back.

Quantities are stored as whole thousandths of the Product's unit (1.5 kg is `1500`), because floating-point sums drift. The API still accepts and returns ordinary numbers (`1.5`).

## Considered Options

- **Sum the Movements on every read**: cannot disagree with the history, but slows down as it grows, and the database cannot forbid a negative result with a simple constraint.
- **Floating-point quantities**: rejected because `0.1 + 0.2` is not `0.3`, so the stock level would gather errors.

## Consequences

- The stock level is changed only by recording a Movement. Any other write makes it disagree with the history.
- The stock level column must be `BigInt`: Prisma's `Int` is 32-bit, and thousandths would overflow it at about 2.1 million units.
- Prisma's schema cannot express `CHECK`, so it is added to the migration by hand. SQLite migrations that rebuild the table drop it silently; add it again in each of them.
