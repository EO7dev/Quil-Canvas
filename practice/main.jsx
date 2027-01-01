import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Orbit,
  Eye,
  EyeOff,
  ArrowUpRight,
  Wifi,
  X,
  ChevronRight,
  Bell,
} from "lucide-react";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./app.css";

import { Activity, useEffect, useLayoutEffect } from "react";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Send,
  CreditCard,
  ReceiptText,
  Users,
  ChartNoAxesCombined,
  Target,
  PiggyBank,
  Split,
  Settings,
  Menu,
  ArrowDownLeft,
} from "lucide-react";
import { installOrbit } from "./fixtures";
import { Flows, initial, money, Modal } from "./flows";
import { SplitBill } from "./SplitBill";
import "./split-bill.css";
const pages = {
  "/": ["Overview", LayoutDashboard],
  "/transactions": ["Transactions", ArrowLeftRight],
  "/payments": ["Payments", Send],
  "/cards": ["Cards", CreditCard],
  "/invoices": ["Invoices", ReceiptText],
  "/customers": ["Customers", Users],
  "/budgets": ["Budgets", Target],
  "/savings": ["Savings", PiggyBank],
  "/analytics": ["Analytics", ChartNoAxesCombined],
  "/split": ["Split a bill", Split],
  "/settings": ["Settings", Settings],
};
function Balance({ model }) {
  const [hide, setHide] = useState(false);
  return (
    <section
      className="balance"
      data-quil-layer="Balance card"
      style={{
        padding: 30,
        borderRadius: 22,
        backgroundColor: "#b5b1ff",
        color: "#1e1b41",
      }}
    >
      <div className="between">
        <button onClick={() => setHide(!hide)}>
          Total balance {hide ? <EyeOff /> : <Eye />}
        </button>
        <Wifi />
      </div>
      <strong>{hide ? "••••••" : money(model.balance)}</strong>
      <div className="number" data-quil-layer="Card number">
        ••••　••••　••••　4289
      </div>
      <div className="between">
        {model.name} <b>VISA</b>
      </div>
    </section>
  );
}
function Chart({ annual }) {
  const [period, choose] = useState(annual ? "year" : "week");
  return (
    <section
      className="chart"
      data-quil-layer="Cash flow"
      data-quil-evidence={period === "year" ? "annual" : undefined}
      style={{ padding: 24, borderRadius: 22 }}
    >
      <div className="between">
        <h2>Cash flow</h2>
        <select
          aria-label="Period"
          value={period}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="week">Last 7 days</option>
          <option value="year">Last 7 months</option>
        </select>
      </div>
      <small className="legend">
        <i />
        Income <i />
        Expenses
      </small>
      <div className="bars" data-quil-layer="Chart bars">
        {(period === "week"
          ? [42, 75, 55, 88, 68, 96, 74]
          : [66, 35, 73, 92, 55, 81, 64]
        ).map((n, i) => (
          <div key={i}>
            <span style={{ height: n + "%" }} />
            <span style={{ height: n * 0.57 + "%" }} />
            <small>
              {
                (period === "week"
                  ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
                  : ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"])[i]
              }
            </small>
          </div>
        ))}
      </div>
    </section>
  );
}
function Ledger({ model, edit, scene, compact }) {
  const [search, find] = useState("");
  const [filter, setFilter] = useState(scene === "pending" ? "Pending" : "All");
  const [status, setStatus] = useState(
    ["loading", "error", "empty"].includes(scene) ? scene : "ready",
  );
  const [detail, open] = useState(
    ["receipt", "dispute"].includes(scene)
      ? model.rows[scene === "receipt" ? 0 : 1]
      : null,
  );
  const [confirm, ask] = useState(scene === "dispute");
  const items = compact
    ? model.rows.slice(0, 3)
    : model.rows.filter(
        (r) =>
          [r.name, r.type]
            .join(" ")
            .toLowerCase()
            .includes(search.trim().toLowerCase()) &&
          (filter === "All" || r.status === filter),
      );
  function close() {
    open(null);
    ask(false);
  }
  return (
    <section
      className="transactions"
      data-quil-layer="Activity list"
      style={{ padding: 24, borderRadius: 22 }}
    >
      <div className="between">
        <h2>{compact ? "Recent transactions" : "Account activity"}</h2>
        {compact ? (
          <a href="/transactions">
            View all <ArrowUpRight />
          </a>
        ) : (
          <select
            aria-label="Status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {["All", "Completed", "Pending", "Declined", "Disputed"].map(
              (v) => (
                <option key={v}>{v}</option>
              ),
            )}
          </select>
        )}
      </div>
      {!compact && (
        <input
          type="search"
          aria-label="Search activity"
          placeholder="Search merchants or categories"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
      )}
      {status !== "ready" ? (
        <div className="empty" data-quil-evidence={status} role="status">
          {status === "loading" && <div className="skeleton" />}
          <h2>
            {
              {
                loading: "Loading transactions…",
                error: "Couldn’t refresh activity",
                empty: "No activity yet",
              }[status]
            }
          </h2>
          <p>
            {
              {
                loading: "Preparing your statement.",
                error: "Your connection was interrupted.",
                empty: "Payments and deposits will appear here.",
              }[status]
            }
          </p>
          <button className="action" onClick={() => setStatus("ready")}>
            {status === "error" ? "Retry" : "Show sample activity"}
          </button>
        </div>
      ) : (
        <div data-quil-evidence={filter === "Pending" ? "pending" : undefined}>
          {!items.length && (
            <div className="empty">
              No matching transactions{" "}
              <button
                onClick={() => {
                  find("");
                  setFilter("All");
                }}
              >
                Clear filters
              </button>
            </div>
          )}
          {items.map((row) => (
            <button
              className="transaction"
              data-quil-layer="Transaction"
              key={row.id}
              onClick={() => open(row)}
            >
              <span>
                <b style={{ background: row.tint }}>{row.name[0]}</b>
                {row.name}
              </span>
              <span>{row.type}</span>
              <span>{row.date}</span>
              <em data-status={row.status}>{row.status}</em>
              <span>
                {row.amount > 0 ? "+" : "−"}
                {money(Math.abs(row.amount))}
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      {detail && (
        <Modal
          title={confirm ? "Report transaction" : "Details"}
          evidence={confirm ? "dispute" : "receipt"}
          close={close}
        >
          <h2>{detail.name}</h2>
          <strong className="amount">{money(detail.amount)}</strong>
          {confirm ? (
            <>
              <p>
                This will mark the transaction as disputed in this demo. No
                money will move.
              </p>
              <button
                className="action"
                onClick={() => {
                  edit({
                    rows: model.rows.map((r) =>
                      r.id === detail.id ? { ...r, status: "Disputed" } : r,
                    ),
                  });
                  close();
                }}
              >
                Confirm dispute
              </button>
              <button onClick={() => ask(false)}>Go back</button>
            </>
          ) : (
            <>
              <dl>
                <dt>Category</dt>
                <dd>{detail.type}</dd>
                <dt>Date</dt>
                <dd>{detail.date}</dd>
                <dt>Status</dt>
                <dd>{detail.status}</dd>
                <dt>Reference</dt>
                <dd>OR-{detail.id}</dd>
              </dl>
              {detail.status === "Completed" && detail.amount < 0 && (
                <button className="soft" onClick={() => ask(true)}>
                  Report a problem
                </button>
              )}
            </>
          )}
        </Modal>
      )}
    </section>
  );
}
function App() {
  const [path, route] = useState(location.pathname);
  const [base, update] = useState(() => initial(null));
  const [fixture, setFixture] = useState(null);
  const scene = fixture?.scene;
  const model = fixture?.model ?? base;
  useLayoutEffect(
    () =>
      installOrbit((value) => {
        setFixture(
          value
            ? { scene: value, model: initial(value), path: location.pathname }
            : null,
        );
        notify(value === "alerts");
      }),
    [],
  );
  const [menu, toggle] = useState(false),
    [alerts, notify] = useState(false);
  const edit = (patch) =>
    fixture
      ? setFixture(
          (prev) => prev && { ...prev, model: { ...prev.model, ...patch } },
        )
      : update((prev) => ({ ...prev, ...patch }));
  useEffect(() => {
    const back = () => {
      route(location.pathname);
      toggle(false);
      notify(false);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  function navigate(e) {
    const a = e.target.closest("a");
    if (
      !a ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      e.button ||
      a.origin !== location.origin
    )
      return;
    e.preventDefault();
    if (a.pathname !== path) history.pushState(null, "", a.pathname);
    route(a.pathname);
    toggle(false);
    notify(false);
    window.scrollTo(0, 0);
  }
  const current = path in pages ? path : "/";
  const active = path === fixture?.path ? scene : null;
  const nav = (
    <>
      <a className="brand" href="/">
        <Orbit /> Orbit
      </a>
      <nav aria-label="Orbit pages">
        {Object.entries(pages).map(([href, [title, Icon]], i) => (
          <React.Fragment key={href}>
            {[0, 4, 6].includes(i) && (
              <small>
                {i === 0 ? "Workspace" : i === 4 ? "Business" : "Planning"}
              </small>
            )}
            <a href={href} aria-current={current === href ? "page" : undefined}>
              <Icon />
              {title}
            </a>
          </React.Fragment>
        ))}
      </nav>
      <small className="foot">Orbit Finance · Demo</small>
    </>
  );
  return (
    <div className="orbit" data-quil-layer="Orbit" onClick={navigate}>
      <aside className="rail" data-quil-layer="Navigation">
        {nav}
      </aside>
      {menu && (
        <Modal title="Navigation" close={() => toggle(false)}>
          {nav}
        </Modal>
      )}
      <div className="surface" data-quil-layer="Workspace">
        <header data-quil-layer="Account bar">
          <button
            className="mobile"
            aria-label="Open menu"
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <span>Personal workspace</span>
          <button aria-label="Notifications" onClick={() => notify(true)}>
            <Bell />
            {model.alerts && <i />}
          </button>
          <a className="avatar" href="/settings" aria-label="Profile">
            {model.name
              .split(" ")
              .map((s) => s[0])
              .join("")
              .slice(0, 2)}
          </a>
        </header>
        <main key={path} data-quil-layer={pages[current][0]}>
          <div className="between heading" data-quil-layer="Page heading">
            <h1 style={{ fontSize: 32, color: "#1d1e29" }}>
              {current === "/"
                ? "Good morning, " + model.name.split(" ")[0]
                : pages[current][0]}
            </h1>
            {current !== "/payments" && (
              <a className="payment" href="/payments">
                Send money <ArrowUpRight />
              </a>
            )}
          </div>
          {current === "/split" ? (
            <SplitBill model={model} edit={edit} scene={active} />
          ) : current === "/" ? (
            <>
              <div className="panels" data-quil-layer="Overview panels">
                <Balance model={model} />
                <Chart />
              </div>
              <div className="metrics" data-quil-layer="Quick insights">
                {[
                  [
                    "/invoices",
                    "Outstanding",
                    money(
                      model.invoices
                        .filter((i) => i.status !== "Paid")
                        .reduce((n, i) => n + i.amount, 0),
                    ),
                    ReceiptText,
                  ],
                  ["/savings", "In savings", money(model.saved), PiggyBank],
                  [
                    "/budgets",
                    "Monthly spend",
                    money(model.budgets.reduce((n, b) => n + b.spent, 0)),
                    Target,
                  ],
                ].map(([href, label, value, Icon]) => (
                  <a key={href} href={href}>
                    <Icon />
                    <div>
                      <small>{label}</small>
                      <strong>{value}</strong>
                    </div>
                    <ChevronRight />
                  </a>
                ))}
              </div>
              <Activity mode={active ? "hidden" : "visible"}>
                <Ledger model={base} edit={edit} compact />
              </Activity>
              {active && (
                <Ledger
                  key={active}
                  model={model}
                  edit={edit}
                  compact
                  scene={active}
                />
              )}
            </>
          ) : (
            <>
              <Activity mode={active ? "hidden" : "visible"}>
                {current === "/transactions" ? (
                  <Ledger model={base} edit={edit} />
                ) : (
                  <Flows
                    path={current}
                    model={base}
                    edit={edit}
                    Chart={Chart}
                  />
                )}
              </Activity>
              {active &&
                (current === "/transactions" ? (
                  <Ledger
                    key={active}
                    model={model}
                    edit={edit}
                    scene={active}
                  />
                ) : (
                  <Flows
                    key={active}
                    path={current}
                    model={model}
                    edit={edit}
                    scene={active}
                    Chart={Chart}
                  />
                ))}
            </>
          )}
        </main>
      </div>
      {alerts && (
        <Modal
          title="Notifications"
          evidence="alerts"
          close={() => notify(false)}
        >
          {model.alerts ? (
            <>
              <a href="/invoices">
                <ReceiptText /> An invoice is overdue <ChevronRight />
              </a>
              <a href="/transactions">
                <ArrowDownLeft /> View recent activity <ChevronRight />
              </a>
              <button className="soft" onClick={() => edit({ alerts: false })}>
                Mark all read
              </button>
            </>
          ) : (
            <p>You’re up to date.</p>
          )}
        </Modal>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
