import React, { useState, useRef, useLayoutEffect } from "react";
import {
  X,
  ChevronRight,
  CheckCircle2,
  LockKeyhole,
  SlidersHorizontal,
  Wallet,
  ArrowUpRight,
} from "lucide-react";
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
export const money = (cents) => dollars.format(cents / 100);
const parse = (value) =>
  /^\d{1,7}(\.\d{1,2})?$/.test(value) ? Math.round(Number(value) * 100) : 0;
const clients = ["Ada Cole", "Miles Chen", "Ivy James", "Daniel King"];
export function initial(scene) {
  const success = scene === "sent",
    achieved = scene === "achieved";
  return {
    name: "Alex Morgan",
    alerts: true,
    mail: true,
    frozen: scene === "frozen",
    limit: 350000,
    balance: 2486000 - (success ? 25000 : achieved ? 180000 : 0),
    saved: achieved ? 500000 : 320000,
    budgets: [
      ["Software", 87200, scene === "exceeded" ? 80000 : 100000],
      ["Travel", 43500, 90000],
      ["Dining", 32200, 50000],
      ["Shopping", 39000, 75000],
    ].map(([name, spent, cap]) => ({ name, spent, cap })),
    invoices: [
      ["Studio website", 0, 120000, "Overdue"],
      ["Brand strategy", 1, 85000, "Sent"],
      ["Mobile design", 2, 240000, "Paid"],
      ["Illustrations", 3, 65000, "Paid"],
    ].map(([name, client, amount, status], i) => ({
      id: 1041 - i,
      name,
      client,
      amount,
      status,
    })),
    rows: [
      ...(success
        ? [[clients[0], "Transfer", -25000, "Completed", "#6e63cc"]]
        : achieved
          ? [["Studio fund", "Savings", -180000, "Completed", "#6e63cc"]]
          : []),
      ["Stripe", "Payment received", 245000, "Completed", "#6759de"],
      ["Spotify", "Subscription", -1299, "Completed", "#288967"],
      ["Figma", "Software", -4500, "Completed", "#20212f"],
      ["Amazon", "Shopping", -12900, "Pending", "#a86224"],
      ["Notion", "Software", -3000, "Completed", "#323246"],
      ["Ivy James", "Transfer", 240000, "Completed", "#6749a1"],
      ["Uber", "Travel", -2770, "Declined", "#2b3441"],
      ["Airbnb", "Travel", -43500, "Pending", "#e05873"],
    ].map(([name, type, amount, status, tint], i) => ({
      id: 8431 - i,
      name,
      type,
      amount,
      status,
      tint,
      date: i === 0 && (achieved || success) ? "Today" : "Dec " + (24 - i),
    })),
  };
}
export function Modal({ title, evidence, close, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      data-quil-layer="Dialog"
      ref={ref}
      aria-label={title}
      data-quil-evidence={evidence}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <article
        data-quil-layer="Details"
        style={{ padding: 28, borderRadius: 20, backgroundColor: "#ffffff" }}
      >
        <div className="between">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </article>
    </dialog>
  );
}
function Meter({ amount, max }) {
  return (
    <div
      className="meter"
      data-quil-layer="Progress"
      aria-label={"Progress " + Math.round((amount / max) * 100) + "%"}
    >
      <div
        style={{
          width: Math.min(100, (amount / max) * 100) + "%",
          backgroundColor: amount > max ? "#ce5f42" : "#7668ed",
        }}
      />
    </div>
  );
}
function Amount({ value, set, label = "Amount", error }) {
  return (
    <label>
      {label} (USD)
      <input
        inputMode="decimal"
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder="0.00"
        aria-invalid={!!error}
      />
      {error && <span role="alert">{error}</span>}
    </label>
  );
}
function Row({ name, detail, value, onClick }) {
  return (
    <button className="row" data-quil-layer="List item" onClick={onClick}>
      <span className="avatar">{name[0]}</span>
      <span>
        {name}
        <small>{detail}</small>
      </span>
      <strong>{value}</strong>
      <ChevronRight />
    </button>
  );
}
function Payments({ model, edit, scene, spend }) {
  const [who, choose] = useState(0),
    [amount, set] = useState(scene === "limit" ? "30000" : scene ? "250" : ""),
    [step, go] = useState(
      scene === "review" ? "review" : scene === "sent" ? "sent" : "form",
    );
  const cents = parse(amount);
  const error =
    amount && !cents
      ? "Enter a positive amount with up to two decimals."
      : cents > model.balance
        ? "Insufficient balance. Try a smaller amount."
        : "";
  return (
    <div className="grid" data-quil-layer="Columns">
      <section
        className="box"
        data-quil-layer="Payment panel"
        style={{ padding: 28, borderRadius: 22 }}
        data-quil-evidence={
          step === "sent"
            ? "sent"
            : error && cents > model.balance
              ? "limit"
              : undefined
        }
      >
        {step === "sent" ? (
          <div className="empty">
            <CheckCircle2 />
            <h2>Transfer completed</h2>
            <strong className="amount">{money(cents)}</strong>
            <p>Sent to {clients[who]} in this demo.</p>
            <a href="/transactions">
              View activity <ArrowUpRight />
            </a>
            <button
              className="soft"
              onClick={() => {
                go("form");
                set("");
              }}
            >
              Send another
            </button>
          </div>
        ) : (
          <form
            data-quil-layer="Transfer form"
            onSubmit={(e) => {
              e.preventDefault();
              if (cents && !error) go("review");
            }}
          >
            <h2>Bank transfer</h2>
            <label>
              Recipient
              <select
                value={who}
                onChange={(e) => choose(Number(e.target.value))}
              >
                {clients.map((c, i) => (
                  <option key={c} value={i}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <Amount value={amount} set={set} error={error} />
            <div className="between">
              <small>Available balance</small>
              <b>{money(model.balance)}</b>
            </div>
            <button className="action" disabled={!cents || !!error}>
              Review transfer
            </button>
            <small>Demo only. No real transfers.</small>
          </form>
        )}
      </section>
      <section className="box">
        <h2>Quick send</h2>
        {clients.map((c, i) => (
          <Row
            key={c}
            name={c}
            detail={"Checking •• " + (3442 + i)}
            onClick={() => {
              choose(i);
              go("form");
            }}
          />
        ))}
      </section>
      {step === "review" && (
        <Modal
          title="Review transfer"
          evidence="review"
          close={() => go("form")}
        >
          <strong className="amount">{money(cents)}</strong>
          <dl>
            <dt>To</dt>
            <dd>{clients[who]}</dd>
            <dt>Fee</dt>
            <dd>$0.00</dd>
            <dt>Remaining</dt>
            <dd>{money(model.balance - cents)}</dd>
          </dl>
          <button
            className="action"
            onClick={() => {
              spend(cents, clients[who], "Transfer");
              go("sent");
            }}
          >
            Confirm demo transfer
          </button>
        </Modal>
      )}
    </div>
  );
}
function Cards({ model, edit, scene }) {
  const [panel, open] = useState(scene),
    [limit, set] = useState(String(model.limit / 100));
  return (
    <div className="grid" data-quil-layer="Columns">
      <div>
        <section
          className="balance plastic"
          data-quil-layer="Personal card"
          style={{
            padding: 28,
            borderRadius: 22,
            backgroundColor: "#24233d",
            color: "#ffffff",
          }}
        >
          <div className="between">
            <strong>Orbit</strong>
            <Wallet />
          </div>
          <div className="number">••••　••••　••••　4289</div>
          <div className="between">
            {model.name}
            <b>VISA</b>
          </div>
        </section>
        <p
          className="state"
          data-quil-evidence={model.frozen ? "frozen" : undefined}
        >
          {model.frozen
            ? "Frozen · Purchases paused"
            : "Active · Personal card"}
        </p>
      </div>
      <section className="box">
        <h2>Card controls</h2>
        <p>Personal Visa •••• 4289</p>
        <button
          className="row"
          data-quil-layer="List item"
          onClick={() => open("freeze")}
        >
          <LockKeyhole />
          {model.frozen ? "Unfreeze card" : "Freeze card"}
          <ChevronRight />
        </button>
        <button
          className="row"
          data-quil-layer="List item"
          onClick={() => {
            set(String(model.limit / 100));
            open("controls");
          }}
        >
          <SlidersHorizontal />
          Monthly limit<strong>{money(model.limit)}</strong>
          <ChevronRight />
        </button>
      </section>
      {panel === "freeze" && (
        <Modal
          title={model.frozen ? "Resume purchases?" : "Pause purchases?"}
          evidence="freeze"
          close={() => open(null)}
        >
          <p>This changes only the simulated card.</p>
          <button
            className="action"
            onClick={() => {
              edit({ frozen: !model.frozen });
              open(null);
            }}
          >
            Confirm
          </button>
        </Modal>
      )}
      {panel === "controls" && (
        <Modal title="Card limits" evidence="controls" close={() => open(null)}>
          <Amount
            label="Monthly limit"
            value={limit}
            set={set}
            error={!parse(limit) && "Enter a positive limit."}
          />
          <button
            className="action"
            disabled={!parse(limit)}
            onClick={() => {
              edit({ limit: parse(limit) });
              open(null);
            }}
          >
            Save limit
          </button>
        </Modal>
      )}
    </div>
  );
}
function Business({ path, model, edit, scene }) {
  const people = path === "/customers";
  const [query, search] = useState(scene === "noResults" ? "Zoe" : ""),
    [profile, pick] = useState(scene === "profile" ? 0 : null);
  const [filter, change] = useState(scene === "overdue" ? "Overdue" : "All"),
    [panel, open] = useState(
      scene === "remind"
        ? model.invoices[0]
        : scene === "draft"
          ? "draft"
          : null,
    );
  const [who, setWho] = useState(0),
    [amount, set] = useState(""),
    [title, name] = useState(""),
    [notice, say] = useState("");
  const matches = clients.filter((c) =>
    c.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const list = model.invoices.filter(
    (i) => filter === "All" || i.status === filter,
  );
  const owed = (index) =>
    model.invoices
      .filter((i) => i.client === index && i.status !== "Paid")
      .reduce((sum, i) => sum + i.amount, 0);
  function draft(i) {
    setWho(i);
    set("");
    name("");
    open("draft");
    pick(null);
    say("");
  }
  return (
    <section
      data-quil-layer={people ? "Client list" : "Invoice list"}
      className="box"
      style={{ padding: 26, borderRadius: 20 }}
    >
      <div className="between wrap">
        <h2>{people ? "Client directory" : "Billing history"}</h2>
        <button className="action" onClick={() => draft(0)}>
          New invoice
        </button>
      </div>
      {notice && (
        <p role="status" className="state">
          {notice}
        </p>
      )}
      {people ? (
        <>
          <input
            aria-label="Search customers"
            value={query}
            placeholder="Search customers"
            onChange={(e) => search(e.target.value)}
          />
          {matches.map((c) => (
            <Row
              name={c}
              key={c}
              detail="Outstanding balance"
              value={money(owed(clients.indexOf(c)))}
              onClick={() => pick(clients.indexOf(c))}
            />
          ))}
          {!matches.length && (
            <div className="empty" data-quil-evidence="noResults">
              No matching customers
              <button className="soft" onClick={() => search("")}>
                Clear search
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="tabs" data-quil-layer="Filters">
            {["All", "Sent", "Overdue", "Paid"].map((s) => (
              <button
                key={s}
                aria-pressed={filter === s}
                onClick={() => change(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <div
            data-quil-evidence={filter === "Overdue" ? "overdue" : undefined}
          >
            {list.map((i) => (
              <Row
                key={i.id}
                name={clients[i.client]}
                detail={"INV-" + i.id + " · " + i.status}
                value={money(i.amount)}
                onClick={() => open(i)}
              />
            ))}
            {!list.length && <p>No invoices here.</p>}
          </div>
        </>
      )}
      {profile !== null && (
        <Modal
          title="Customer profile"
          evidence="profile"
          close={() => pick(null)}
        >
          <h2>{clients[profile]}</h2>
          <small>Balance due</small>
          <strong className="amount">{money(owed(profile))}</strong>
          {model.invoices
            .filter((i) => i.client === profile)
            .map((i) => (
              <Row
                key={i.id}
                name={i.name}
                detail={i.status}
                value={money(i.amount)}
                onClick={() => {
                  pick(null);
                  open(i);
                }}
              />
            ))}
          <button className="action" onClick={() => draft(profile)}>
            Invoice this customer
          </button>
        </Modal>
      )}
      {panel === "draft" ? (
        <Modal title="New invoice" evidence="draft" close={() => open(null)}>
          <label>
            Customer
            <select
              value={who}
              onChange={(e) => setWho(Number(e.target.value))}
            >
              {clients.map((c, i) => (
                <option key={c} value={i}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Service
            <input
              value={title}
              maxLength={48}
              placeholder="Design services"
              onChange={(e) => name(e.target.value)}
            />
          </label>
          <Amount
            value={amount}
            set={set}
            error={amount && !parse(amount) && "Enter a valid amount."}
          />
          <button
            className="action"
            disabled={!title.trim() || !parse(amount)}
            onClick={() => {
              const id = model.invoices[0].id + 1;
              edit({
                invoices: [
                  {
                    id,
                    client: who,
                    name: title.trim(),
                    amount: parse(amount),
                    status: "Sent",
                  },
                  ...model.invoices,
                ],
              });
              open(null);
              change("All");
              say("Invoice INV-" + id + " created in Orbit. No email sent.");
            }}
          >
            Create demo invoice
          </button>
        </Modal>
      ) : (
        panel && (
          <Modal
            title={"Invoice INV-" + panel.id}
            evidence={panel.status === "Overdue" ? "remind" : undefined}
            close={() => open(null)}
          >
            <h2>{panel.name}</h2>
            <p>
              {clients[panel.client]} · {panel.status}
            </p>
            <strong className="amount">{money(panel.amount)}</strong>
            {panel.status !== "Paid" && (
              <>
                <p>Reminder preview</p>
                <blockquote>
                  Hi {clients[panel.client].split(" ")[0]}, a quick reminder
                  that {money(panel.amount)} is due for {panel.name}.
                </blockquote>
                <button
                  className="action"
                  onClick={() => {
                    say(
                      "Demo reminder queued for " +
                        clients[panel.client] +
                        ". No email sent.",
                    );
                    open(null);
                  }}
                >
                  Queue demo reminder
                </button>
              </>
            )}
          </Modal>
        )
      )}
    </section>
  );
}
function Budgets({ model, edit, scene }) {
  const [index, choose] = useState(scene === "editBudget" ? 0 : null),
    [amount, set] = useState("1000");
  const item = model.budgets[index];
  return (
    <div className="budgets" data-quil-layer="Budgets">
      {model.budgets.map((b, i) => (
        <section
          className="box"
          data-quil-layer={b.name}
          key={b.name}
          data-quil-evidence={
            i === 0 && b.spent > b.cap ? "exceeded" : undefined
          }
        >
          <div className="between">
            <h2>{b.name}</h2>
            <button
              className="soft"
              aria-label={"Edit " + b.name}
              onClick={() => {
                choose(i);
                set(String(b.cap / 100));
              }}
            >
              Edit
            </button>
          </div>
          <strong className="amount">{money(b.spent)}</strong>
          <Meter amount={b.spent} max={b.cap} />
          <p>
            {money(Math.abs(b.cap - b.spent))}{" "}
            {b.spent > b.cap ? "over budget" : "left"} · {money(b.cap)} limit
          </p>
        </section>
      ))}
      {item && (
        <Modal
          title={item.name + " budget"}
          evidence="editBudget"
          close={() => choose(null)}
        >
          <Amount
            label="Budget"
            value={amount}
            set={set}
            error={!parse(amount) && "Enter a valid budget."}
          />
          <button
            className="action"
            disabled={!parse(amount)}
            onClick={() => {
              edit({
                budgets: model.budgets.map((b, i) =>
                  i === index ? { ...b, cap: parse(amount) } : b,
                ),
              });
              choose(null);
            }}
          >
            Save budget
          </button>
        </Modal>
      )}
    </div>
  );
}
function Savings({ model, scene, spend }) {
  const [open, show] = useState(scene === "deposit"),
    [amount, set] = useState("250");
  const remaining = 500000 - model.saved,
    cents = parse(amount);
  const error =
    cents > remaining
      ? "Amount exceeds the goal."
      : cents > model.balance
        ? "Insufficient balance."
        : !cents
          ? "Enter a positive amount."
          : "";
  return (
    <section
      className="box goal"
      data-quil-layer="Studio fund"
      data-quil-evidence={!remaining ? "achieved" : undefined}
    >
      <Wallet />
      <h2>Studio fund</h2>
      <strong className="amount">{money(model.saved)}</strong>
      <Meter amount={model.saved} max={500000} />
      <p>
        {remaining ? money(remaining) + " to reach $5,000" : "Goal reached"}
      </p>
      {remaining > 0 && (
        <button className="action" onClick={() => show(true)}>
          Add funds
        </button>
      )}
      {open && (
        <Modal title="Add funds" evidence="deposit" close={() => show(false)}>
          <p>Available {money(model.balance)}</p>
          <Amount value={amount} set={set} error={error} />
          <button
            className="action"
            disabled={!!error}
            onClick={() => {
              spend(cents, "Studio fund", "Savings");
              show(false);
            }}
          >
            Move to savings
          </button>
        </Modal>
      )}
    </section>
  );
}
function Preferences({ model, edit, scene }) {
  const [name, set] = useState(model.name),
    [mail, toggle] = useState(model.mail),
    [saved, save] = useState(scene === "saved");
  return (
    <section className="box narrow" data-quil-layer="Preferences">
      <h2>Profile and alerts</h2>
      <label>
        Display name
        <input
          maxLength={24}
          value={name}
          onChange={(e) => {
            set(e.target.value);
            save(false);
          }}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={mail}
          onChange={() => {
            toggle(!mail);
            save(false);
          }}
        />
        Monthly summaries
      </label>
      <button
        className="action"
        disabled={!name.trim()}
        onClick={() => {
          edit({ name: name.trim(), mail });
          save(true);
        }}
      >
        Save preferences
      </button>
      {saved && (
        <p role="status" data-quil-evidence="saved" className="state">
          Preferences saved for this session.
        </p>
      )}
      <p>All data is simulated. Reload to reset this preview.</p>
    </section>
  );
}
export function Flows(props) {
  const { path, model, edit, Chart, scene } = props;
  function spend(amount, name, type) {
    if (amount <= 0 || amount > model.balance) return;
    edit({
      balance: model.balance - amount,
      saved: model.saved + (type === "Savings" ? amount : 0),
      rows: [
        {
          name,
          type,
          amount: -amount,
          id: model.rows[0].id + 1,
          date: "Today",
          status: "Completed",
          tint: "#6558c9",
        },
        ...model.rows,
      ],
    });
  }
  if (path === "/payments") return <Payments {...props} spend={spend} />;
  if (path === "/cards") return <Cards {...props} />;
  if (path === "/invoices" || path === "/customers")
    return <Business {...props} />;
  if (path === "/budgets") return <Budgets {...props} />;
  if (path === "/savings") return <Savings {...props} spend={spend} />;
  if (path === "/settings") return <Preferences {...props} />;
  return (
    <div className="grid" data-quil-layer="Columns">
      <Chart annual={scene === "annual"} />
      <section className="box">
        <h2>Spend by category</h2>
        {model.budgets.map((b) => (
          <div key={b.name} className="category" data-quil-layer="Category">
            <div className="between">
              <span>{b.name}</span>
              <b>{money(b.spent)}</b>
            </div>
            <Meter
              amount={b.spent}
              max={Math.max(...model.budgets.map((x) => x.spent))}
            />
          </div>
        ))}
        <a href="/budgets">
          Manage budgets <ArrowUpRight />
        </a>
      </section>
    </div>
  );
}
