import React, { useId, useState, type CSSProperties } from "react";
import {
  ArrowUpRight,
  ArrowDownLeft,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Bell,
  Wifi,
  Plus,
  MoreHorizontal,
  X,
  Check,
  ArrowLeftRight,
  Layers,
  CreditCard,
  SlidersHorizontal,
} from "lucide-react";
export const pages = [
  "Overview",
  "Transactions",
  "Cards",
  "Payments",
  "Analytics",
  "Settings",
];
export const states = ["Default", "Empty", "Loading", "Error"];
export const widths = [1080, 768, 390];
export const devices = ["Desktop", "Tablet", "Mobile"];
export type Model = Record<string, CSSProperties>;
export const base: Model = {
  "Balance card": {
    backgroundColor: "#AEABFF",
    borderRadius: 22,
    padding: 30,
    color: "#161632",
    opacity: 1,
    height: 246,
    width: 426,
  },
  "Cash flow": {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 24,
    color: "#191B25",
    height: 246,
  },
  "Recent transactions": {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 24,
    color: "#191B25",
  },
  Navigation: { backgroundColor: "#FFFFFF", padding: 36, color: "#252737" },
  "Page title": { color: "#161822", fontSize: 31, fontWeight: 600 },
  Details: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 30,
    color: "#161822",
  },
};
const rows = [
  ["Stripe", "Payment received", "Dec 24, 2026", "+$2,450.00", "#6855fc", "S"],
  ["Spotify", "Subscription", "Dec 23, 2026", "−$12.99", "#21ce70", ""],
  ["Figma", "Software", "Dec 22, 2026", "−$45.00", "#171824", ""],
  ["Amazon", "Shopping", "Dec 21, 2026", "−$129.00", "#ffad47", "a"],
  ["Notion", "Software", "Dec 20, 2026", "−$18.00", "#222", "N"],
  ["Uber", "Travel", "Dec 19, 2026", "−$25.30", "#191919", "U"],
];
function Merchant({ row: r }: { row: string[] }) {
  return (
    <span className="omerch" style={{ background: r[4] }}>
      {r[5] ||
        (r[0] === "Spotify" ? (
          <svg viewBox="0 0 30 30">
            <path
              d="M5 10q11-3 20 2M6 15q9-3 17 2M8 20q7-2 13 2"
              stroke="#0e291b"
              strokeWidth="2.7"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          <svg viewBox="0 0 20 30">
            {["#ff5b36", "#ff8f91", "#a55afa", "#16bdff", "#08cf91"].map(
              (c, i) => (
                <circle
                  key={i}
                  cx={5 + (i % 2) * 10}
                  cy={5 + Math.floor(i / 2) * 10}
                  r="5"
                  fill={c}
                />
              ),
            )}
          </svg>
        ))}
    </span>
  );
}
function Waves() {
  const id = useId();
  return (
    <svg
      className="owaves"
      viewBox="0 0 426 246"
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x2=".9" y2=".34">
          <stop stopColor="#fff" stopOpacity=".15" />
          <stop offset=".42" stopColor="#f0eeff" />
          <stop offset=".72" stopColor="#5144cb" />
          <stop offset="1" stopColor="#eeeaff" />
        </linearGradient>
      </defs>
      {Array.from({ length: 105 }, (_, i) => (
        <path
          key={i}
          d={`M ${-50 + i * 2} 294 C ${330 + i * 1.4} ${268 - i * 1.7}, ${160 + i * 2.4} ${-94 + i * 3.5}, ${495 + i} ${-23 + i * 2.5}`}
          fill="none"
          stroke={"url(#" + id + ")"}
          strokeWidth="1.2"
          opacity=".75"
        />
      ))}
    </svg>
  );
}
export function Orbit({
  route,
  state,
  model,
  heading,
  editTitle,
  select,
  navigate,
  active,
  tool,
  interior,
  highlight,
  reset,
  open,
}: {
  route: number;
  state: number;
  model: Model;
  heading: string;
  editTitle: () => void;
  select: (s: string) => void;
  navigate: (i: number) => void;
  active: string;
  tool: string;
  interior: (s: string) => React.ReactNode;
  highlight: string;
  reset: () => void;
  open: (s: string) => void;
}) {
  const [pop, show] = useState(""),
    [hide, toggle] = useState(false),
    [monthly, period] = useState(false),
    [detail, view] = useState(0),
    [filter, setFilter] = useState("All");
  const props = (s: string) => ({
    "data-part": s,
    "data-chosen": active === s,
    "data-flash": highlight === s,
    style: model[s],
  });
  const openPop = (s: string) => {
    show(s);
    open(s);
  };
  const list = rows.filter((r) => filter === "All" || r[1] === filter);
  return (
    <div
      className="orbit"
      data-tool={tool}
      onClickCapture={(e) => {
        if (tool === "Interact") return;
        e.stopPropagation();
        e.preventDefault();
        if (tool === "Select")
          select(
            (e.target as HTMLElement).closest<HTMLElement>("[data-part]")
              ?.dataset.part || "",
          );
      }}
    >
      <div
        className="ohead"
        {...props("Navigation")}
        style={{ ...model.Navigation, paddingBlock: 0 }}
      >
        <button className="ologo" onClick={() => navigate(0)}>
          <svg
            viewBox="0 0 32 32"
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
          >
            {[0, 1, 2].map((i) => (
              <ellipse
                key={i}
                cx={12 + 4 * i}
                cy="16"
                rx="7"
                ry="13"
                transform={`rotate(30 ${12 + 4 * i} 16)`}
              />
            ))}
          </svg>
          Orbit
        </button>
        <div className="onav">
          {pages.slice(0, 5).map((p, i) => (
            <button
              key={p}
              className={i === route ? "ocurrent" : ""}
              onClick={() => navigate(i)}
            >
              {p}
            </button>
          ))}
        </div>
        <button
          aria-label="Notifications"
          onClick={() => openPop("Notifications")}
        >
          <Bell />
        </button>
        <button className="ouser" onClick={() => openPop("Account")}>
          AM
        </button>
        {interior("Navigation")}
      </div>
      <div className="ocontent">
        <div className="otitle">
          <div
            {...props("Page title")}
            onDoubleClick={() => {
              if (tool === "Select") editTitle();
            }}
          >
            {heading}
            {interior("Page title")}
          </div>
          <div className="oactions">
            <button onClick={() => openPop("Add money")}>
              <Plus />
              Add money
            </button>
            <button onClick={() => openPop("Send money")}>
              <ArrowUpRight />
              Send money
            </button>
          </div>
        </div>
        {state === 2 ? (
          <div className="oloader" aria-label="Loading">
            <div />
            <div />
            <div />
          </div>
        ) : state === 3 ? (
          <div className="oempty">
            Unable to load your account<button onClick={reset}>Retry</button>
          </div>
        ) : (
          <>
            {[0, 2, 4].includes(route) && (
              <div className="ohero">
                {route !== 4 && (
                  <div className="ocard" {...props("Balance card")}>
                    <div className="oart">
                      <Waves />
                    </div>
                    <div className="ocopy">
                      <div className="obal">
                        Total balance{" "}
                        <button
                          aria-label="Toggle balance"
                          onClick={() => toggle(!hide)}
                        >
                          {hide ? <EyeOff /> : <Eye />}
                        </button>
                        <Wifi
                          style={{
                            transform: "rotate(90deg)",
                            marginLeft: "auto",
                          }}
                        />
                      </div>
                      <div className="oamount">
                        {hide ? "••••••" : state === 1 ? "$0.00" : "$24,860.00"}
                      </div>
                      <div className="onumber">••••　••••　••••　4289</div>
                      <div className="ofoot">
                        Alex Morgan<b>VISA</b>
                      </div>
                    </div>
                    {interior("Balance card")}
                  </div>
                )}
                {route !== 2 && (
                  <div className="ochart" {...props("Cash flow")}>
                    <div className="osub">
                      Cash flow
                      <button onClick={() => period(!monthly)}>
                        {monthly ? "This year" : "Last 7 days"}
                        <ChevronDown />
                      </button>
                    </div>
                    <div className="olegend">
                      <span />
                      Income
                      <span />
                      Expenses
                    </div>
                    <div className="obars">
                      <div className="oaxis">
                        {["$6k", "$4k", "$2k", "$0"].map((a) => (
                          <div key={a}>{a}</div>
                        ))}
                      </div>
                      {(monthly
                        ? [54, 76, 45, 88, 62, 94, 68]
                        : [48, 74, 56, 89, 65, 96, 70]
                      ).map((v, i) => (
                        <div className="ocol" key={i}>
                          <div style={{ height: state === 1 ? 0 : v + "%" }} />
                          <div
                            style={{
                              height:
                                state === 1
                                  ? 0
                                  : v *
                                      [0.57, 0.68, 0.51, 0.6, 0.44, 0.58, 0.62][
                                        i
                                      ] +
                                    "%",
                            }}
                          />
                          <span>
                            {
                              (monthly
                                ? [
                                    "Jun",
                                    "Jul",
                                    "Aug",
                                    "Sep",
                                    "Oct",
                                    "Nov",
                                    "Dec",
                                  ]
                                : [
                                    "Mon",
                                    "Tue",
                                    "Wed",
                                    "Thu",
                                    "Fri",
                                    "Sat",
                                    "Sun",
                                  ])[i]
                            }
                          </span>
                        </div>
                      ))}
                    </div>
                    {interior("Cash flow")}
                  </div>
                )}
              </div>
            )}
            {route === 5 ? (
              <div className="oempty">
                Alex Morgan
                <button onClick={() => openPop("Account")}>View profile</button>
              </div>
            ) : (
              <div className="olist" {...props("Recent transactions")}>
                <div className="osub">
                  {route === 3
                    ? "Payments"
                    : route === 1
                      ? "All transactions"
                      : "Recent transactions"}
                  {route === 1 ? (
                    <select
                      aria-label="Category"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      {Array.from(
                        new Set(["All", ...rows.map((r) => r[1])]),
                      ).map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  ) : (
                    <button onClick={() => navigate(1)}>
                      View all <ArrowUpRight />
                    </button>
                  )}
                </div>
                {state === 1 ? (
                  <div className="oempty">No transactions yet</div>
                ) : (
                  <>
                    <div className="orow olabels">
                      <span>Merchant</span>
                      <span>Category</span>
                      <span>Date</span>
                      <span>Status</span>
                      <span>Amount</span>
                    </div>
                    {list.slice(0, route === 0 ? 3 : 6).map((r) => (
                      <button
                        key={r[0]}
                        className="orow"
                        onClick={() => {
                          view(rows.indexOf(r));
                          openPop("Transaction details");
                        }}
                      >
                        <span>
                          <Merchant row={r} />
                          {r[0]}
                        </span>
                        <span>{r[1]}</span>
                        <span>{r[2]}</span>
                        <span>
                          <em>Completed</em>
                        </span>
                        <span>{r[3]}</span>
                      </button>
                    ))}
                  </>
                )}
                {interior("Recent transactions")}
              </div>
            )}
          </>
        )}
      </div>
      {pop && (
        <div className="oshade" onClick={() => openPop("")}>
          <div
            {...props("Details")}
            className="odetail"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="osub">
              {pop}
              <button aria-label="Close overlay" onClick={() => openPop("")}>
                <X />
              </button>
            </div>
            {pop === "Transaction details" ? (
              <>
                <Merchant row={rows[detail]} />
                <strong>{rows[detail][0]}</strong>
                {rows[detail][3]} · Completed
              </>
            ) : pop === "Notifications" ? (
              "You’re all caught up."
            ) : pop === "Account" ? (
              <>
                {pages.map((p, i) => (
                  <button
                    key={p}
                    onClick={() => {
                      openPop("");
                      navigate(i);
                    }}
                  >
                    {p}
                  </button>
                ))}
              </>
            ) : (
              <>
                Available balance · $24,860.00
                <input aria-label="Amount" placeholder="$0.00" type="number" />
                <small>Demo account · Transfers are disabled</small>
              </>
            )}
            {interior("Details")}
          </div>
        </div>
      )}
    </div>
  );
}
