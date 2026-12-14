# Xero Practice Manager

Tiles for an accounting practice that runs on Xero Practice Manager. They read straight from Xero through the **Xero Practice Manager API** connector (`xero-practice-manager-api`), which the Xero Official extension ships. Nothing is changed in Xero.

## Setup

1. Install **Xero Official**.
2. In Connections, connect **Xero Practice Manager API** and sign in with a Xero login that can see the Practice Manager account.

Xero lets an app use Practice Manager only after the app is registered as a Xero app partner and has completed Xero's security self-assessment. Until then the sign-in is refused by Xero.

## Tiles

- **Clients** (`list_clients_paged`): name, phone, email and postal address of the first 500 clients that are not archived or deleted.
- **Open Jobs** (`list_current_jobs`): job number, name, client, due date and state of current jobs.
- **Recent Time** (`list_time`): time sheet entries of the last 30 days with staff member, job, task, date, minutes and note.
- **Team Schedule** and **Time Boxing** are static demos and read nothing.

## Source

Operations and field names follow Xero's Practice Manager API version 3.1: https://developer.xero.com/documentation/api/practice-manager-3-1/overview-practice-manager
