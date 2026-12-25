# @parceleta/n8n-nodes-parceleta

Track parcels in [n8n](https://n8n.io) with [Parceleta](https://parceleta.dev): add tracking numbers from any app, read where a parcel is, and start a workflow when it moves.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Example workflows](#example-workflows) · [Limits](#limits) · [Development](#development)

## Installation

In n8n open **Settings → Community nodes → Install** and enter `@parceleta/n8n-nodes-parceleta`. More in the [community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/).

No Install button? n8n 3 hides nodes that n8n has not reviewed yet. Set `N8N_UNVERIFIED_PACKAGES_ENABLED=true` on your server and restart n8n.

## Credentials

1. Create a free account at [parceleta.dev](https://parceleta.dev).
2. In the dashboard open **Developers** and create an API key. It starts with `pt_sk_`.
3. In n8n create a **Parceleta API** credential and paste the key.

## Operations

**Parceleta**

| Resource | Operation | Does |
|---|---|---|
| Parcel | Create | Starts tracking a number and returns where the parcel is |
| Parcel | Get | One parcel |
| Parcel | Get Many | All parcels, or the one with a given tracking number or reference |
| Parcel | Update | Corrects the carrier or the reference |
| Parcel | Refresh | Asks the carrier for the latest status now |
| Parcel | Delete | Stops tracking |
| Carrier | Get Many | All carriers |
| Carrier | Detect | Which carriers a number can belong to |

**Parceleta Trigger** starts a workflow when a parcel gets a new status, or on every scan. Choose only some statuses under Options, for example Delivered.

**Simplify** is on by default and returns ten fields: `id`, `trackingNumber`, `reference`, `status`, `statusLabel`, `summary`, `carrierName`, `lastEventAt`, `lastEvent` and `lastLocation`. Switch it off for everything, such as all scans.

Pick a parcel or a carrier from the list, or choose **By ID** to use the value from another step.

Statuses: `PENDING`, `IN_TRANSIT`, `CUSTOMS_HOLD`, `OUT_FOR_DELIVERY`, `AVAILABLE_FOR_PICKUP`, `DELIVERED`, `EXCEPTION`, `EXPIRED`.

## Example workflows

- **Tell the customer:** Parceleta Trigger (Statuses: Out for Delivery, Available for Pickup) → Gmail: send a message with `{{ $json.summary }}`.
- **Track new orders:** your shop's "order shipped" trigger → Parceleta: Create with the tracking number, and the order number as Reference.
- **Catch problems:** Parceleta Trigger (Statuses: Exception, Customs Hold) → Slack: send a message to your support channel.

## Limits

Every new tracking number uses one credit of your [plan](https://parceleta.dev/pricing). Adding the same number again, reading, refreshing and the trigger don't. When the credits of the month are used up, Create returns an error and parcels you already track go on.

## Compatibility

Tested with n8n 2.49 and 3.7. Needs no other packages.

## Resources

- [Parceleta API documentation](https://parceleta.dev/docs)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)

## Development

```bash
npm install
npm run lint
npm test          # the trigger's rules
npm run test:n8n  # every operation in a real n8n, needs Docker
```

## License

[MIT](LICENSE)
