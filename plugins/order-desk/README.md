# Order Desk

An order-intake agent. It reads incoming purchase orders from emails and documents, finds the customer, matches each line to your catalogue, converts units to your pack sizes, and applies each customer's notes and rules. Simple orders that pass every check can be confirmed automatically; everything else goes to a person to review, and each correction is saved so the same fix is not needed twice.

Packaged from a MyHub workspace via the /developer Plugins page.

## What's in the box

- **Automations:** Order Desk: find customer, Order Desk: match and convert, Order Desk: check order, Order Desk: release to warehouse, Order Desk: fix lines, Order Desk: register order, Order Desk: reject order, Order Desk: release clean order, Order Desk: change customer rules, Order Desk: take in order (installed as Draft — publish in the installing workspace)
- **Custom tables:** Customer memory, Orders, Order lines (review and publish during extension setup)
- **Setup:** Order Desk setup (each person reviews their configuration and account bindings)
- **Pages:** Orders (installed as Draft — publish in the installing workspace)
- **Processes:** Order intake
- **Capabilities:** Create order in Pronto, Read from Pronto
- **Evaluations:** Order intake, batch-01 (97 orders), Order intake, one of every kind, Order intake, three simple scenarios
- **Agent views:** Overview, Setup pages
- **Inbound doors:** Orders (each is a private address other systems send messages to)
- **Menu section:** Order Desk (its pages and tables are added to the sidebar under it on install)
- **API connectors:** pronto (for tiles, reports and automations; agents cannot use them)
- **Skills:** 2
- **Agents:** 1

## Configuration

No configuration variables are required.
