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

const pages = {
  "/": "Overview",
  "/transactions": "Transactions",
  "/cards": "Cards",
  "/payments": "Payments",
  "/analytics": "Analytics",
};
const entries = [
  ["Stripe", "Payment received", "Dec 24", "+$2,450.00", "#6759de"],
  ["Spotify", "Subscription", "Dec 23", "−$12.99", "#288967"],
  ["Figma", "Software", "Dec 22", "−$45.00", "#20212f"],
  ["Amazon", "Shopping", "Dec 21", "−$129.00", "#bc6d22"],
  ["Notion", "Software", "Dec 19", "−$30.00", "#323246"],
];
function Balance() {
  const [hide, setHide] = useState(false);
  return (
    <section
      className="balance"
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
      <strong>{hide ? "••••••" : "$24,860.00"}</strong>
      <div className="number">••••　••••　••••　4289</div>
      <div className="between">
        Alex Morgan <b>VISA</b>
      </div>
    </section>
  );
}
function Chart() {
  const [period, choose] = useState("week");
  return (
    <section className="chart" style={{ padding: 24, borderRadius: 22 }}>
      <div className="between">
        <h2>Cash flow</h2>
        <select
          aria-label="Period"
          value={period}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="week">Last 7 days</option>
          <option value="year">This year</option>
        </select>
      </div>
      <small>Income　·　Expenses</small>
      <div className="bars">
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
function App() {
  const path = location.pathname;
  const [detail, open] = useState(null);
  const [filter, set] = useState("All");
  return (
    <>
      <header>
        <a href="/">
          <Orbit />
          Orbit
        </a>
        <nav>
          {Object.entries(pages).map(([href, name]) => (
            <a
              key={href}
              href={href}
              aria-current={path === href ? "page" : undefined}
            >
              {name}
            </a>
          ))}
        </nav>
        <button
          aria-label="Notifications"
          onClick={() => open(["Notifications", "You’re up to date."])}
        >
          <Bell />
        </button>
        <b>AM</b>
      </header>
      <main>
        <div className="between">
          <h1 style={{ fontSize: 32, color: "#1d1e29" }}>
            {path === "/" ? "Good morning, Alex" : pages[path]}
          </h1>
          <a className="payment" href="/payments">
            Payments <ArrowUpRight />
          </a>
        </div>
        {["/", "/cards", "/analytics"].includes(path) && (
          <div className="panels">
            {path !== "/analytics" && <Balance />}
            {path !== "/cards" && <Chart />}
          </div>
        )}
        <section
          className="transactions"
          style={{ padding: 24, borderRadius: 22 }}
        >
          <div className="between">
            <h2>Recent transactions</h2>
            {path === "/" ? (
              <a href="/transactions">
                View all <ArrowUpRight />
              </a>
            ) : (
              <select
                aria-label="Category"
                value={filter}
                onChange={(e) => set(e.target.value)}
              >
                {["All", ...new Set(entries.map((item) => item[1]))].map(
                  (v) => (
                    <option key={v}>{v}</option>
                  ),
                )}
              </select>
            )}
          </div>
          {entries
            .slice(0, path === "/" ? 3 : 5)
            .filter((row) => filter === "All" || row[1] === filter)
            .map((row) => (
              <button
                className="transaction"
                key={row[0]}
                onClick={() => open(row)}
              >
                <span>
                  <b style={{ background: row[4] }}>{row[0][0]}</b>
                  {row[0]}
                </span>
                <span>{row[1]}</span>
                <span>{row[2]}</span>
                <em>Completed</em>
                <span>{row[3]}</span>
                <ChevronRight />
              </button>
            ))}
        </section>
      </main>
      {detail && (
        <div className="shade" onClick={() => open(null)}>
          <article
            role="dialog"
            aria-label="Details"
            style={{
              padding: 28,
              borderRadius: 20,
              backgroundColor: "#ffffff",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="between">
              <h2>Details</h2>
              <button aria-label="Close" onClick={() => open(null)}>
                <X />
              </button>
            </div>
            <h1>{detail[0]}</h1>
            <p>{detail[1]}</p>
            <strong>{detail[3]}</strong>
          </article>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
