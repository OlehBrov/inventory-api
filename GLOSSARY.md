# Inventory

Keeps track of the stock of a small shop and of the people who work with it.

## Language

**Worker**:
A person who works with the shop's stock and has their own account, identified by email. An account is never shared, for example by a shift.
_Avoid_: User, employee, staff member

**Product**:
A kind of goods that the shop keeps in stock, measured in exactly one unit.
_Avoid_: Item, good, article

**SKU**:
The code that the shop gives a Product to tell it apart from all others. Letter case does not matter.
_Avoid_: Article number, product code, barcode

**Unit**:
What a Product's quantity is measured in: piece, kilogram, litre or metre.
_Avoid_: Measure, UoM

**Movement**:
A permanent record that a quantity of one Product came into or left the stock, made by one Worker. A mistake is corrected by an opposite Movement, never by changing the record.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A Movement that brings a quantity of a Product into the stock.
_Avoid_: Delivery, arrival, incoming

**Issue**:
A Movement that takes a quantity of a Product out of the stock for any reason, including a sale, damage or a correction.
_Avoid_: Write-off, sale, shipment, outgoing

**Stock level**:
The quantity of a Product in stock now: all its Receipts minus all its Issues. It is never negative.
_Avoid_: Balance, remainder, inventory
