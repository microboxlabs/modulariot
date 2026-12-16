/** How the symptoms list shows its cases. */
export type SymptomsView = "table" | "cards";

/**
 * The symptoms list's view, chosen on the server for the deployment:
 * `SYMPTOMS_PAST_LIST` "true" shows the table, laid out as the list's table
 * was before; anything else (or nothing) the cards. Read at each request.
 */
export function symptomsView(): SymptomsView {
  return process.env.SYMPTOMS_PAST_LIST === "true" ? "table" : "cards";
}
