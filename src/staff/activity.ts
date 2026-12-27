import type { Activity } from "../../shared/staff.ts";

/** What the activity list says. */
export const ACTIVITY: Record<Activity["what"], string> = {
  signedIn: "Signed in", joined: "Joined the staff", passwordChanged: "Changed their password",
  orderAccepted: "Accepted order {order} from table {table}", orderReady: "Order {order} from table {table} is ready", orderCompleted: "Completed order {order} from table {table}",
  orderReopened: "Moved order {order} from table {table} back", orderRejected: "Rejected order {order} from table {table}: {reason}", dishRejected: "Rejected {dish} in order {order} from table {table}: {reason}",
  dishRestored: "Put {dish} back in order {order} from table {table}", orderPrinted: "Printed order {order} from table {table}",
  tableAdded: "Added table {table}", tableRenamed: "Renamed table {table} to {to}", tableRemoved: "Deleted table {table}", tableOff: "Switched off the QR code of table {table}",
  tableOn: "Switched on the QR code of table {table}", tableNewCode: "Made a new QR code for table {table}", tableCleared: "Cleared table {table}",
  roomChanged: "Changed the floor plan",
  dishAdded: "Added {dish} for {price}", dishChanged: "Changed {dish}", priceChanged: "Changed the price of {dish} from {from} to {to}", dishRemoved: "Deleted {dish}",
  soldOut: "Marked {dish} as sold out", backOnMenu: "Put {dish} back on the menu", optionsChanged: "Changed the options {options}", optionsRemoved: "Deleted the options {options}",
  categoriesChanged: "Changed the categories or the order of the menu",
  settingsChanged: "Changed the settings", closed: "Closed the restaurant for orders", reopened: "Opened the restaurant for orders", recordsCleared: "Deleted all orders and reviews",
  staffInvited: "Added {person} ({role})", staffChanged: "Changed the account of {person}", staffOff: "Switched off the account of {person}", staffOn: "Switched on the account of {person}",
  staffRemoved: "Removed {person}", staffLink: "Made a new link for {person}",
};
