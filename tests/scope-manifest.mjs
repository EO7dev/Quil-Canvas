// Independent, half-open UTF-16 offsets in the checked-in LF fixture.
// Changing a fixture requires review of these values, never mapper output.
export const routes = {
  "/billing/42": ["b1", "b2", "b3"],
  "/reports": ["r1", "r2"],
};
export const component = "Card.jsx";
export const spans = {
  instance: ["scope.css", 160, 167, "initial"],
  wrongInstance: ["scope.css", 192, 199, "initial"],
  page: ["scope.css", 128, 135, "initial"],
  global: ["scope.css", 258, 263, "320px"],
  unrelated: ["scope.css", 285, 290, "320px"],
  narrow: ["scope.css", 310, 315, "302px"],
  wide: ["scope.css", 365, 370, "302px"],
  token: ["scope.css", 50, 54, "12px"],
  shadow: ["scope.css", 95, 99, "28px"],
  inactive: ["scope.css", 405, 409, "42px"],
  padding: ["card.module.css", 17, 20, "6px"],
  radius: ["card.module.css", 63, 66, "8px"],
  layout: ["main.jsx", 1096, 1105, "Workspace"],
  callerA: ["main.jsx", 1582, 1591, "<Label />"],
  callerB: ["main.jsx", 1600, 1609, "<Label />"],
  row: ["main.jsx", 1685, 1692, "Invoice"],
  card: [component, 196, 203, "Balance"],
  other: ["other.jsx", 112, 119, "Balance"],
};
export const impact = {
  instance: ["b1"],
  page: ["b1", "b2", "b3"],
  global: ["b1", "b2", "b3", "r1", "r2"],
};
export const widths = [
  [600, "narrow"],
  [767, "narrow"],
  [768, "wide"],
  [900, "wide"],
];
