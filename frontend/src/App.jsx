import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";

const navigation = [
  ["overview", "Overview", "◫"],
  ["transactions", "Today's Transactions", "₹"],
  ["enquiries", "Customer Enquiries", "☷"],
  ["tasks", "Tasks to do", "✓"],
  ["credentials", "Customer Applications", "▣"],
  ["sops", "SOP library", "▤"],
  ["customers", "Customers", "♧"],
  ["documents", "Documents", "▧"],
  ["staff", "Admin & Staff", "♙"],
  ["activity", "Audit activity", "◷"],
];
const statuses = ["open", "in_progress", "waiting_documents", "completed"];
const statusNames = { open: "Open", in_progress: "In progress", waiting_documents: "Waiting for documents", completed: "Completed" };
const AUTO_REFRESH_MS = 30000; // reload data every 30 seconds
const fontOptions = {
  Inter: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
  Poppins: '"Poppins", system-ui, sans-serif',
  Nunito: '"Nunito", system-ui, sans-serif',
  Roboto: '"Roboto", system-ui, sans-serif',
  "Device default": 'system-ui, -apple-system, "Segoe UI", sans-serif',
};
const loadPrefs = () => {
  try {
    const font = localStorage.getItem("crm-font");
    return { scale: Number(localStorage.getItem("crm-scale")) || 1.25, font: fontOptions[font] ? font : "Inter", dark: localStorage.getItem("crm-dark") === "true" };
  } catch { return { scale: 1.25, font: "Inter", dark: false }; }
};
const fmtDate = (value) => value ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—";



function previewCustomerCode(name, mobile, customers) {
  const cleanName = String(name || "").trim();
  const digits = String(mobile || "").replace(/\D/g, "");

  const existing = customers.find(customer =>
    customer.name.trim().toLowerCase() === cleanName.toLowerCase() &&
    customer.mobile.replace(/\D/g, "") === digits
  );

  if (existing) return existing.customerCode;

  const first = cleanName.split(/\s+/)[0].toUpperCase();
  const namePart = first.length > 3 ? first.slice(0, 4) : first;

  const date = new Date();
  const monthLetter = "ABCDEFGHIJKL"[date.getMonth()];

  const baseCode =
    `CRM-${date.getFullYear()}${monthLetter}-${namePart}${digits.slice(-4)}`;

  if (!customers.some(c => c.customerCode === baseCode)) {
    return baseCode;
  }

  let sequence = 1;

  while (customers.some(c =>
    c.customerCode === `${baseCode}-${String(sequence).padStart(3, "0")}`
  )) {
    sequence++;
  }

  return `${baseCode}-${String(sequence).padStart(3, "0")}`;
}





function CustomerLookup({ customers, name, mobile, onNameChange, onMobileChange, selectedCustomer, onSelect, nameRequired = false, namePlaceholder = "Type customer name", mobilePlaceholder = "Enter mobile number" }) {
  const [open, setOpen] = useState(false);
  const query = `${name || ""} ${mobile || ""}`.trim().toLowerCase();
  const digits = String(mobile || "").replace(/\D/g, "");
  const matches = query ? customers.filter(customer => {
    const customerName = String(customer.name || "").toLowerCase();
    const customerMobile = String(customer.mobile || "").replace(/\D/g, "");
    const nameMatch = name.trim() && customerName.includes(name.trim().toLowerCase());
    const mobileMatch = digits.length >= 2 && customerMobile.includes(digits);
    return nameMatch || mobileMatch;
  }).slice(0, 8) : [];
  return <div className="customer-lookup">
    <label>Customer name<input value={name} onChange={event => { onNameChange(event.target.value); onSelect(null); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={namePlaceholder} autoComplete="off" required={nameRequired} /></label>
    <label>Mobile number<input type="tel" inputMode="tel" value={mobile} onChange={event => { onMobileChange(event.target.value); onSelect(null); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={mobilePlaceholder} autoComplete="off" /></label>
    {open && matches.length > 0 && <div className="customer-match-list">{matches.map(customer => <button type="button" key={customer._id} onClick={() => { onSelect(customer); onNameChange(customer.name || ""); onMobileChange(customer.mobile || ""); setOpen(false); }}><b>{customer.name}</b><span>{customer.customerCode} · {customer.mobile || "No mobile"}</span></button>)}</div>}
    {selectedCustomer && <p className="selected-customer">Selected: {selectedCustomer.customerCode} · Existing customer linked</p>}
    {open && query && !matches.length && <p className="form-hint">No matching customer. You can continue entering a new customer manually.</p>}
    {open && <button type="button" className="lookup-dismiss" onClick={() => setOpen(false)}>Close suggestions</button>}
  </div>;
}

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem("crm-token") || "");
  const [user, setUser] = useState(null);
  const [page, setPage] = useState("overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [data, setData] = useState({ customers: [],  enquiries: [], tasks: [], sops: [], documents: [], credentials: [], users: [], logs: [], dashboard: null });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [showLogin, setShowLogin] = useState(!token);
  const [prefs, setPrefs] = useState(loadPrefs);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--ts", String(prefs.scale));
    root.style.setProperty("--font", fontOptions[prefs.font]);
    root.dataset.theme = prefs.dark ? "dark" : "light";
    try { localStorage.setItem("crm-scale", String(prefs.scale)); localStorage.setItem("crm-font", prefs.font); localStorage.setItem("crm-dark", String(!!prefs.dark)); } catch { /* storage blocked */ }
  }, [prefs]);

  const api = useCallback(async (url, options = {}) => {
    const headers = { ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers };
    const response = await fetch(url, { ...options, headers });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Request failed (${response.status}).`);
    }
    if (response.status === 204) return null;
    return response.json();
  }, [token]);

  const refresh = useCallback(async (silent = false) => {
    if (!token) return;
    if (!silent) { setLoading(true); setError(""); }
    try {
      const me = await api("/api/auth/me");
      setUser(me.user);
      if (me.user.mustChangePassword) return;
      const [dashboard, customers, enquiries, tasks, sops, documents, credentials] = await Promise.all([
        api("/api/dashboard"), api("/api/customers"), api("/api/enquiries"), api("/api/tasks"), api("/api/sops"), api("/api/documents"), api("/api/application-credentials"),
      ]);
      setData((old) => ({ ...old, dashboard, customers: customers.customers, enquiries: enquiries.enquiries, tasks: tasks.tasks, sops: sops.sops, documents: documents.documents, credentials: credentials.items }));
      if (me.user.role !== "staff") {
        const [users, logs] = await Promise.all([
          api("/api/users"),
          me.user.role === "superadmin" ? api("/api/audit") : Promise.resolve({ logs: [] }),
        ]);
        setData((old) => ({ ...old, users: users.users, logs: logs.logs }));
      } else {
        setData((old) => ({ ...old, users: [], logs: [] }));
      }
    } catch (requestError) {
      if (!silent) setError(requestError.message);
      if (requestError.message.includes("session") || requestError.message.includes("Sign in")) logout();
    } finally { if (!silent) setLoading(false); }
  }, [api, token]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!token) return undefined;
    const tick = () => { if (document.visibilityState === "visible") refresh(true); };
    const timer = window.setInterval(tick, AUTO_REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [token, refresh]);

  function logout() {
    sessionStorage.removeItem("crm-token");
    setToken("");
    setUser(null);
    setShowLogin(true);
  }
  async function login(event) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const result = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
      sessionStorage.setItem("crm-token", result.token);
      setToken(result.token);
      setUser(result.user);
      setShowLogin(false);
    } catch (requestError) { setError(requestError.message); }
  }
  async function runAction(action, successMessage) {
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
      setNotice(successMessage);
      return true;
    } catch (requestError) { setError(requestError.message); }
    return false;
  }

  const isAdmin = user && user.role !== "staff";
  const canAudit = user?.role === "superadmin";
  const filteredCustomers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data.customers;
    return data.customers.filter((customer) => `${customer.name} ${customer.customerCode} ${customer.mobile}`.toLowerCase().includes(term));
  }, [data.customers, search]);

  if (!token || showLogin) return <Login onSubmit={login} error={error} />;
  if (!user) return <div className="loading-screen">Loading your workspace…</div>;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "menu-open" : ""}`}>
        <button type="button" className="menu-toggle" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? "✕ Close" : "☰ Menu"}</button>
        <div className="brand"><span className="brand-mark">O</span><span>office<span className="brand-light">crm</span><small>CLIENT SERVICES</small></span></div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {navigation.filter(([id]) => (id !== "staff" || isAdmin) && (id !== "activity" || canAudit)).map(([id, label, icon]) => (
            <button key={id} className={`nav-item ${page === id ? "active" : ""}`} onClick={() => { setPage(id); setMenuOpen(false); }}>
              <span className="nav-icon">{icon}</span>{label}{id === "tasks" && data.dashboard?.openTasks > 0 && <span className="nav-count">{data.dashboard.openTasks}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {/* <div className="help-card"><span className="help-icon">?</span><b>Need a hand?</b><p>Your customer records and files are stored securely.</p></div>*/}
          <div className="profile">
            <div className="avatar">{initials(user.name)}</div>
            <div className="profile-copy"><b>{user.name}</b><span>{roleLabel(user.role)}</span></div>
          </div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">Workspace <span>/</span> <b>{navigation.find(([id]) => id === page)?.[1] || "Overview"}</b></div>
          <div className="topbar-right"><span className="live-dot" /> Office workspace <ShareImages api={api} isAdmin={isAdmin} runAction={runAction} /><ProfileMenu user={user} prefs={prefs} setPrefs={setPrefs} onLogout={logout} /></div>
        </header>
        <div className="content">
          {error && <div className="alert alert-error"><span>{error}</span><button onClick={() => setError("")}>×</button></div>}
          {notice && <div className="alert alert-success"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}
          {loading && <div className="refresh-indicator">Updating records…</div>}
          {page === "overview" && <Overview user={user} data={data} setPage={setPage} />}
          {page === "transactions" && <Transactions api={api} isAdmin={isAdmin} />}
          {page === "customers" && <Customers customers={filteredCustomers} allCustomers={data.customers} users={data.users} staff={user} sops={data.sops} search={search} setSearch={setSearch} runAction={runAction} api={api} isAdmin={isAdmin} />}
          {page === "enquiries" && (
                  <Enquiries
                    items={data.enquiries}
                    customers={data.customers}
                    sops={data.sops}
                    api={api}
                    runAction={runAction}
                    isAdmin={isAdmin}
                  />
          )}
          {page === "tasks" && <Tasks tasks={data.tasks} customers={data.customers} sops={data.sops} runAction={runAction} api={api} />}
          {page === "credentials" && <ApplicationDetails items={data.credentials} customers={data.customers} api={api} runAction={runAction} isAdmin={isAdmin} />}
          {page === "sops" && <Sops sops={data.sops} isAdmin={isAdmin} runAction={runAction} api={api} />}
          {page === "documents" && <Documents documents={data.documents} customers={data.customers} api={api} runAction={runAction} />}
          {page === "staff" && isAdmin && <Staff users={data.users} isSuperAdmin={canAudit} api={api} runAction={runAction} />}
          {page === "activity" && canAudit && <Activity logs={data.logs} />}
        </div>
        <footer>Office CRM <span>•</span> Private workspace <span className="footer-date">{new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</span></footer>
      </main>
      {user.mustChangePassword && <PasswordDialog api={api} onComplete={() => { setUser((value) => ({ ...value, mustChangePassword: false })); refresh(); }} />}
    </div>
  );
}

function Login({ onSubmit, error }) {
  return <main className="login-page">
    <div className="login-decoration decoration-one" /><div className="login-decoration decoration-two" />
    <section className="login-card">
      <div className="brand login-brand"><span className="brand-mark">O</span><span>office<span className="brand-light">crm</span><small>CLIENT SERVICES</small></span></div>
      <div className="login-eyebrow">WELCOME BACK</div>
      <h1>Your office, in sync.</h1>
      <p className="login-description">Sign in to manage your customers, daily tasks and documents.</p>
      {error && <div className="alert alert-error">{error}</div>}
      <form className="form-stack" onSubmit={onSubmit}>
        {/* <label>Work email<input name="email" type="email" autoComplete="username" placeholder="you@company.com" required /></label> */}
        <label>Username or email<input name="email" type="text" autoComplete="username" placeholder="Enter your username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required /></label>
        <button className="button button-primary button-wide" type="submit">Sign in <span>→</span></button>
      </form>
      <div className="login-foot"><span className="lock-icon">⌑</span> Authorized staff access only</div>
    </section>
    <div className="login-caption">A little more clarity in every customer conversation.</div>
  </main>;
}

function Overview({ user, data, setPage }) {
  const stats = [
    { label: user.role === "staff" ? "My customers" : "Total customers", value: data.dashboard?.customers ?? "—", note: "Customer records", icon: "♧", color: "lavender" },
    { label: user.role === "staff" ? "My tasks" : "Tasks in progress", value: data.dashboard?.openTasks ?? "—", note: `${data.dashboard?.tasks ?? 0} total tasks`, icon: "✓", color: "mint" },
    { label: "Documents", value: `${data.dashboard?.documents ?? 0} Records`, note: `${new Set(data.documents.map((item) => item.customer?._id).filter(Boolean)).size} customers`, icon: "▤", color: "peach" },
  ];
  return <div className="page-enter">
    <div className="page-heading heading-row"><div><div className="eyebrow">YOUR DAY AT A GLANCE</div><h1>Good {timeGreeting()}, {user.name.split(" ")[0]} <span className="wave">✦</span></h1><p>Here’s what’s happening across your customer desk today.</p></div><div className="today-pill"><span>◷</span> {new Date().toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}</div></div>
    <div className="stats-grid">{stats.map((stat) => <div className="stat-card" key={stat.label}><div className={`stat-icon ${stat.color}`}>{stat.icon}</div><span className="stat-label">{stat.label}</span><b className="stat-value">{stat.value}</b><span className="stat-note">{stat.note}</span></div>)}</div>
    <section className="section-block">
      <div className="section-heading"><div><h2>Quick actions</h2><p>Pick up where your customers need you.</p></div></div>
      <div className="quick-grid">
        <button className="quick-card" onClick={() => setPage("customers")}><span className="quick-icon qi-blue">＋</span><span><b>Register a customer</b><small>Add a new customer visit</small></span><i>→</i></button>
        <button className="quick-card" onClick={() => setPage("tasks")}><span className="quick-icon qi-green">✓</span><span><b>Create a task</b><small>Keep the next step moving</small></span><i>→</i></button>
        <button className="quick-card" onClick={() => setPage("documents")}><span className="quick-icon qi-orange">↥</span><span><b>Find a document</b><small>View customer files</small></span><i>→</i></button>
      </div>
    </section>
    <section className="section-block">
      <div className="section-heading"><div><h2>Recent sign-ins</h2><p>Your login activity is recorded for office attendance.</p></div></div>
      <div className="table-card"><table><thead><tr><th>TEAM MEMBER</th><th>DATE & TIME</th><th>STATUS</th></tr></thead><tbody>
        {(data.dashboard?.recentVisits || []).map((visit) => <tr key={visit._id}><td><div className="person-cell"><span className="avatar avatar-tiny">{initials(visit.user?.name || user.name)}</span><b>{visit.user?.name || user.name}</b></div></td><td>{fmtDate(visit.loginAt)}</td><td><span className="status-badge status-active"><i /> Signed in</span></td></tr>)}
        {!data.dashboard?.recentVisits?.length && <EmptyRow colSpan={3} text="Your sign-in history will appear here." />}
      </tbody></table></div>
    </section>
  </div>;
}

function Customers({ customers, allCustomers, users, staff, sops, search, setSearch, runAction, api, isAdmin }) {
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState("");
  const [editCustomer, setEditCustomer] = useState(null);
  const [visitReason, setVisitReason] = useState("");
  const [customerForVisit, setCustomerForVisit] = useState("");
  const [uploading, setUploading] = useState("");
  const [createTaskChoice, setCreateTaskChoice] = useState("no");
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerMobile, setNewCustomerMobile] = useState("");
  const [newCustomerSelected, setNewCustomerSelected] = useState(null);
  const existingCustomer = allCustomers.find(c => c.name.trim().toLowerCase() === newCustomerName.trim().toLowerCase() && c.mobile.replace(/\D/g, "") === newCustomerMobile.replace(/\D/g, "") && newCustomerName.trim() && newCustomerMobile.trim());
  const customerCodePreview = existingCustomer?.customerCode || (newCustomerName.trim() && newCustomerMobile.trim() ? previewCustomerCode(newCustomerName, newCustomerMobile, allCustomers) : "");
  const staffOptions = users.filter((item) => item.role === "staff" && item.active);
  async function createCustomer(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await runAction(() => api("/api/customers", { method: "POST", body: JSON.stringify({ name: form.get("name"), mobile: form.get("mobile"), customerId: newCustomerSelected?._id || null, reason: form.get("reason"), assignedStaff: form.get("assignedStaff") || undefined, createTask: form.get("createTask") === "yes", taskName: form.get("taskName"), sop: form.get("sop") || undefined }) }), "Customer registered.")) { setShowForm(false); setCreateTaskChoice("no"); setNewCustomerName(""); setNewCustomerMobile(""); setNewCustomerSelected(null); }
  }
  async function recordVisit(event) {
    event.preventDefault();
    await runAction(() => api(`/api/customers/${customerForVisit}/visits`, { method: "POST", body: JSON.stringify({ reason: visitReason }) }), "Visit added to the customer record.");
    setCustomerForVisit("");
    setVisitReason("");
  }
  async function saveCustomer(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await runAction(() => api(`/api/customers/${editCustomer._id}`, { method: "PATCH", body: JSON.stringify({ name: form.get("name"), mobile: form.get("mobile"), assignedStaff: form.get("assignedStaff") }) }), "Customer record updated.")) setEditCustomer(null);
  }
  async function deleteCustomer(customer) {
    if (!window.confirm(`Delete ${customer.name} (${customer.customerCode}) together with all their visits, tasks and documents? This cannot be undone.`)) return;
    if (await runAction(() => api(`/api/customers/${customer._id}`, { method: "DELETE" }), "Customer deleted.")) setSelected("");
  }
  async function exportCustomers() {
    const response = await fetch("/api/reports/customers.xlsx", { headers: { Authorization: `Bearer ${sessionStorage.getItem("crm-token")}` } });
    if (!response.ok) { const result = await response.json().catch(() => ({})); throw new Error(result.error || "Could not export customer records."); }
    const blob = await response.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "office-crm-customers.xlsx";
    link.click();
    URL.revokeObjectURL(link.href);
  }
  async function uploadFile(customerId, files) {
    if (!files?.length) return;
    setUploading(customerId);
    await runAction(() => { const body = new FormData(); [...files].forEach(file => body.append("files", file)); return api(`/api/customers/${customerId}/documents`, { method: "POST", body }); }, `${files.length} document(s) uploaded.`);
    setUploading("");
  }
  async function exportNewFiles() { const result = await api("/api/customers/export-new-files", { method: "POST" }); setNotice(`${result.customers} new customer folder(s) and ${result.files} file(s) copied to ${result.folder}.`); }
  return <div className="page-enter">
    <div className="page-heading heading-row"><div><div className="eyebrow">CUSTOMER DIRECTORY</div><h1>Customers</h1><p>Every conversation starts with knowing who’s in front of you.</p></div><div className="heading-actions">{isAdmin && <button className="button button-secondary" onClick={() => runAction(exportCustomers, "Excel export downloaded.")}>↓ Export Excel</button>}<button className="button button-secondary" onClick={() => runAction(exportNewFiles, "New customer files copied to the dated folder.")}>↓ Save new customer files</button><button className="button button-primary" onClick={() => setShowForm(true)}><span>＋</span> Register customer</button></div></div>
    <div className="toolbar"><div className="searchbox"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, customer ID, or mobile" /></div><span className="result-count">{customers.length} {customers.length === 1 ? "customer" : "customers"}</span></div>
    {customerForVisit && <form className="inline-form" onSubmit={recordVisit}><b>Record a new visit</b><input value={visitReason} onChange={(event) => setVisitReason(event.target.value)} placeholder="Reason for visit" required /><button className="button button-primary button-small">Save visit</button><button type="button" className="text-button" onClick={() => setCustomerForVisit("")}>Cancel</button></form>}
    <div className="table-card"><table><thead><tr><th>CUSTOMER</th><th>CUSTOMER ID</th><th>MOBILE</th><th>LAST VISIT</th><th>STAFF</th><th></th></tr></thead><tbody>
      {customers.map((customer) => <Fragment key={customer._id}><tr className={selected === customer._id ? "expanded-row" : ""}>
        <td><button className="customer-link" onClick={() => setSelected(selected === customer._id ? "" : customer._id)}><span className="avatar avatar-tiny">{initials(customer.name)}</span><b>{customer.name}</b></button></td>
        <td><span className="code">{customer.customerCode}</span></td><td>{customer.mobile}</td><td>{fmtDate(customer.visits?.at(-1)?.visitedAt || customer.createdAt)}</td><td>{customer.createdBy?.name || customer.assignedStaff?.name || "—"}</td>
        <td><button className="icon-button" title="Customer actions" onClick={() => setSelected(selected === customer._id ? "" : customer._id)}>···</button></td>
      </tr>{selected === customer._id && <tr className="customer-detail-row"><td colSpan="6"><div className="customer-detail">
          <div><b>Visit history</b>{customer.visits?.slice().reverse().map((visit, index) => <div className="visit-line" key={index}><span className="timeline-dot" /><span>{visit.reason}</span><small>{visit.staff?.name || "Unknown staff"} · {fmtDate(visit.visitedAt)}</small></div>)}</div>
          <div className="customer-actions">{isAdmin && <button className="button button-secondary button-small" onClick={() => setEditCustomer(customer)}>Edit record</button>}{isAdmin && <button className="button button-danger button-small" onClick={() => deleteCustomer(customer)}>Delete</button>}<button className="button button-secondary button-small" onClick={() => setCustomerForVisit(customer._id)}>＋ Add visit</button>
            <label className="button button-secondary button-small upload-label">{uploading === customer._id ? "Uploading…" : "↥ Upload document"}<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={uploading === customer._id} onChange={(event) => { uploadFile(customer._id, event.target.files); event.target.value = ""; }} /></label>
          </div>
        </div></td></tr>}</Fragment>)}
      {!customers.length && <EmptyRow colSpan={6} text={allCustomers.length ? "No customers match your search." : "No customers yet. Register your first customer to get started."} />}
    </tbody></table></div>
    {showForm && <Modal title="Register a customer" onClose={() => { setShowForm(false); setNewCustomerName(""); setNewCustomerMobile(""); setNewCustomerSelected(null); setCreateTaskChoice("no"); }}><form className="form-stack" onSubmit={createCustomer}>
      <CustomerLookup customers={allCustomers} name={newCustomerName} mobile={newCustomerMobile} onNameChange={setNewCustomerName} onMobileChange={setNewCustomerMobile} selectedCustomer={newCustomerSelected} onSelect={setNewCustomerSelected} nameRequired />
      <label>Customer ID<input readOnly value={newCustomerSelected?.customerCode || customerCodePreview || "Will be generated when saved"} /></label>
      <label>Reason for visit<textarea name="reason" placeholder="What brings them in today?" required /></label>
      <fieldset className="radio-field"><legend>Add a task to Tasks to do?</legend><label><input type="radio" name="createTask" value="yes" checked={createTaskChoice === "yes"} onChange={() => setCreateTaskChoice("yes")} /> Yes</label><label><input type="radio" name="createTask" value="no" checked={createTaskChoice === "no"} onChange={() => setCreateTaskChoice("no")} /> No</label></fieldset>
      {createTaskChoice === "yes" && <><label>Task (optional)<input name="taskName" placeholder="Type the task (optional)" /></label><label>Corresponding SOP (optional)<select name="sop" defaultValue=""><option value="">No SOP selected</option>{sops.map(sop => <option key={sop._id} value={sop._id}>{sop.taskName}</option>)}</select></label></>}
      {isAdmin && <label>Created staff member<select name="assignedStaff" required defaultValue=""><option value="" disabled>Select a staff member</option>{staffOptions.map((person) => <option value={person.id} key={person.id}>{person.name}</option>)}</select></label>}
      {isAdmin && !staffOptions.length && <p className="form-hint">Add an active staff account before registering a customer as an admin.</p>}
      <div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setShowForm(false)}>Cancel</button><button className="button button-primary" disabled={isAdmin && !staffOptions.length}>Save customer</button></div>
    </form></Modal>}
    {editCustomer && <Modal title="Edit customer record" onClose={() => setEditCustomer(null)}><form className="form-stack" onSubmit={saveCustomer}>
      <label>Customer name<input name="name" defaultValue={editCustomer.name} required /></label><label>Mobile number<input name="mobile" type="tel" defaultValue={editCustomer.mobile} required /></label>
      <label>Assigned staff member<select name="assignedStaff" defaultValue={editCustomer.assignedStaff?._id || ""} required>{staffOptions.map((person) => <option value={person.id} key={person.id}>{person.name}</option>)}</select></label>
      <div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setEditCustomer(null)}>Cancel</button><button className="button button-primary">Save changes</button></div>
    </form></Modal>}
  </div>;
}


function Enquiries({ items, customers, sops, api, runAction }) {
  const [enquirySearch, setEnquirySearch] = useState("");
  const filteredItems = items.filter((item) => `${item.name || item.customer?.name || ""} ${item.customer?.customerCode || ""} ${item.mobile || ""} ${item.reason || ""} ${item.taskName || ""}`.toLowerCase().includes(enquirySearch.trim().toLowerCase()));
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [reason, setReason] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [showMatches, setShowMatches] = useState(false);
  const [createTaskChoice, setCreateTaskChoice] = useState("no");

  function selectCustomer(customer) {
    setSelectedCustomer(customer);
    setName(customer.name);
    setMobile(customer.mobile || "");
    setShowMatches(false);
  }

  function resetForm() {
    setName("");
    setMobile("");
    setReason("");
    setSelectedCustomer(null);
    setShowMatches(false);
    setCreateTaskChoice("no");
  }

  async function saveEnquiry(event) {
    event.preventDefault();

    const payload = {
      name,
      mobile,
      reason,
      customerId: selectedCustomer?._id || null,
      createTask: createTaskChoice === "yes",
      taskName: document.querySelector("[name='enquiryTaskName']")?.value || "",
      sop: document.querySelector("[name='enquirySop']")?.value || ""
    };

    if (await runAction(
      () => api("/api/enquiries", {
        method: "POST",
        body: JSON.stringify(payload)
      }),
      "Enquiry saved."
    )) {
      setShowForm(false);
      resetForm();
    }
  }

  return (
    <div className="page-enter">
      <div className="page-heading heading-row">
        <div>
          <div className="eyebrow">WALK-IN RECORDS</div>
          <h1>Customer Enquiries</h1>
          <p>Record visitors and their enquiries.</p>
        </div>

        <button
          className="button button-primary"
          onClick={() => setShowForm(true)}
        >
          ＋ Add enquiry
        </button>
      </div>

      <div className="toolbar">
        <div className="searchbox">
          <span>⌕</span>
          <input value={enquirySearch} onChange={(event) => setEnquirySearch(event.target.value)} placeholder="Search name, customer ID, mobile or reason" aria-label="Search customer enquiries" />
        </div>
        <span className="result-count">{filteredItems.length} of {items.length} enquiries</span>
      </div>
      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th>CUSTOMER</th>
              <th>CUSTOMER ID</th>
              <th>MOBILE</th>
              <th>REASON</th>
              <th>DATE</th>
              <th>ACTION</th>
            </tr>
          </thead>

          <tbody>
            {filteredItems.map((item) => (
              <tr key={item._id}>
                <td><b>{item.name || item.customer?.name || "—"}</b></td>
                <td><span className="code">{item.customer?.customerCode || "—"}</span></td>
                <td>{item.mobile || "—"}</td>
                <td>{item.reason || item.taskName || "—"}</td>
                <td>{fmtDate(item.createdAt)}</td>
                <td>{item.taskCreated ? <span className="task-added-label">✓ Added to tasks</span> : <button className="button button-secondary button-small" onClick={() => runAction(() => api(`/api/enquiries/${item._id}/create-task`, { method: "POST" }), "Enquiry added to Tasks to do.")}>＋ Add to tasks</button>}</td>
              </tr>
            ))}

            {!filteredItems.length && (
              <EmptyRow
                colSpan={6}
                text={items.length ? "No enquiries match your search." : "No enquiries recorded yet."}
              />
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <Modal
          title="Add customer enquiry"
          onClose={() => {
            setShowForm(false);
            resetForm();
          }}
        >
          <form className="form-stack" onSubmit={saveEnquiry}>
            <CustomerLookup customers={customers} name={name} mobile={mobile} onNameChange={setName} onMobileChange={setMobile} selectedCustomer={selectedCustomer} onSelect={setSelectedCustomer} nameRequired />
            <label>Customer ID<input readOnly value={selectedCustomer?.customerCode || (name.trim() && mobile.trim() ? previewCustomerCode(name, mobile, customers) : "Generated when saved if this is a new customer")} /></label>
            <fieldset className="radio-field"><legend>Add this customer to Tasks to do?</legend><label><input type="radio" checked={createTaskChoice === "yes"} onChange={() => setCreateTaskChoice("yes")} /> Yes</label><label><input type="radio" checked={createTaskChoice === "no"} onChange={() => setCreateTaskChoice("no")} /> No</label></fieldset>
            {createTaskChoice === "yes" && <><label>Task (optional)<input name="enquiryTaskName" placeholder="Type the task (optional)" /></label><label>Corresponding SOP (optional)<select name="enquirySop" defaultValue=""><option value="">No SOP selected</option>{sops.map(sop => <option key={sop._id} value={sop._id}>{sop.taskName}</option>)}</select></label></>}
            <label>
              Reason for enquiry

              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Enter enquiry details"
              />
            </label>

            <div className="form-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setShowForm(false);
                  resetForm();
                }}
              >
                Cancel
              </button>

              <button className="button button-primary">
                Save enquiry
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}


function Tasks({ tasks, customers, sops, runAction, api }) {
  const [showForm, setShowForm] = useState(false);
  const [customerQuery, setCustomerQuery] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [showCustomerMatches, setShowCustomerMatches] = useState(false);
  const customerMatches = customers.filter(c => customerQuery.trim() && `${c.name} ${c.customerCode} ${c.mobile}`.toLowerCase().includes(customerQuery.toLowerCase())).slice(0, 8);
  async function createTask(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!selectedCustomer) { window.alert("Select a customer from the suggestions."); return; }
    if (await runAction(() => api("/api/tasks", { method: "POST", body: JSON.stringify({ customer: selectedCustomer._id, taskName: form.get("taskName"), sop: form.get("sop") || undefined, details: form.get("details") }) }), "Task created.")) { setShowForm(false); setSelectedCustomer(null); setCustomerQuery(""); }
  }
  async function updateTask(task, patch) {
    await runAction(() => api(`/api/tasks/${task._id}`, { method: "PATCH", body: JSON.stringify(patch) }), "Task updated.");
  }
  return <div className="page-enter">
    <div className="page-heading heading-row"><div><div className="eyebrow">KEEP THE WORK MOVING</div><h1>Tasks to do</h1><p>Track each customer request from first visit to completion.</p></div><button className="button button-primary" onClick={() => setShowForm(true)}><span>＋</span> Create task</button></div>
    <div className="task-list">{tasks.map((task) => <details className="task-card task-accordion" key={task._id}>
      <summary className="task-main"><span className={`task-status-mark mark-${task.status}`} />
        <div className="task-title-area"><div className="task-kicker">{task.customer?.customerCode || "Customer"} <span>·</span> {task.customer?.name || "—"}</div><h3>{task.taskName}</h3></div>
        <div className="task-controls">
          <label className="task-sop-inline" onClick={event => event.stopPropagation()}>SOP<select aria-label="Corresponding SOP" value={task.sop?._id || task.sop || ""} onChange={(event) => updateTask(task, { sop: event.target.value || null })}><option value="">No SOP selected</option>{sops.map((sop) => <option key={sop._id} value={sop._id}>{sop.taskName}</option>)}</select></label>
          <select className={`status-select status-${task.status}`} value={task.status} onClick={event => event.stopPropagation()} onChange={(event) => updateTask(task, { status: event.target.value })}>{statuses.map((status) => <option key={status} value={status}>{statusNames[status]}</option>)}</select>
          <span className="task-expand-hint">Details⌄</span>
        </div>
      </summary>
      <div className="task-expanded"><p className="task-detail-text">{task.details || "No additional task details."}</p>
      <div className="task-meta"><span>♙ {task.staff?.name || "Staff"}</span><span>◷ {fmtDate(task.updatedAt)}</span></div>
      {!!task.requiredDocuments?.length && <div className="checklist"><b>Required documents</b><ul className="task-doc-list">{task.requiredDocuments.map((doc) => <li key={doc}>{doc}</li>)}</ul>{task.pendingDocuments?.length > 0 && <small className="pending-note">Still needed: {task.pendingDocuments.join(", ")}</small>}</div>}
      <div className="task-payment-fields"><label>Payment method<select value={task.paymentMethod || ""} onChange={e => updateTask(task, { paymentMethod: e.target.value })}><option value="">Not recorded</option><option>GPay</option><option>Cash</option><option>Others</option></select></label><label>Amount<input type="number" min="0" step="0.01" defaultValue={task.amount ?? 0} onBlur={e => { if (Number(e.target.value || 0) !== Number(task.amount || 0)) updateTask(task, { amount: Number(e.target.value || 0) }); }} /></label></div>
      </div>
    </details>)}{!tasks.length && <div className="empty-card"><span>✓</span><h3>No tasks on the board</h3><p>Create a task for a customer visit to keep next steps clear.</p></div>}</div>
    {showForm && <Modal title="Create a task" onClose={() => setShowForm(false)}><form className="form-stack" onSubmit={createTask}>
      <label>Customer<input value={customerQuery} onChange={e => { setCustomerQuery(e.target.value); setSelectedCustomer(null); setShowCustomerMatches(true); }} onFocus={() => setShowCustomerMatches(true)} placeholder="Type customer name or mobile" autoComplete="off" required /></label>
      {showCustomerMatches && customerQuery.trim() && <div className="customer-match-list">{customerMatches.map(customer => <button type="button" key={customer._id} onClick={() => { setSelectedCustomer(customer); setCustomerQuery(`${customer.name} · ${customer.customerCode}`); setShowCustomerMatches(false); }}><b>{customer.name}</b><span>{customer.customerCode} · {customer.mobile || "No mobile"}</span></button>)}</div>}
      {selectedCustomer && <p className="selected-customer">Selected: {selectedCustomer.customerCode}</p>}
      <label>Task<input name="taskName" placeholder="Type the task" required /></label>
      <label>Corresponding SOP (optional)<select name="sop" defaultValue=""><option value="">No SOP selected</option>{sops.map((sop) => <option key={sop._id} value={sop._id}>{sop.taskName}</option>)}</select></label>
      <label>Task details<textarea name="details" placeholder="Additional details or follow-up notes" /></label>
      <div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setShowForm(false)}>Cancel</button><button className="button button-primary">Create task</button></div>
    </form></Modal>}
  </div>;
}
function sopMessage(sop) {
  const docs = sop.requiredDocuments?.length
    ? "\n\nRequired documents:\n" + sop.requiredDocuments.map((doc, i) => `${i + 1}. ${doc}`).join("\n")
    : "";
  const fee = `\n\nApplication fee: ₹${Number(sop.applicationFee || 0).toLocaleString("en-IN")}`;
  const links = sop.links?.length ? "\n\nUseful links:\n" + sop.links.map(link => `${link.label}: ${link.url}`).join("\n") : "";
  return `${sop.taskName}\n${sop.description || ""}${docs}${fee}${links}`.trim();
}

function whatsappMessage(sop) {
  if (!sop.requiredDocuments?.length) return `${sop.taskName}\n\nNo documents required.`;
  return `Required documents for ${sop.taskName}:\n\n` + sop.requiredDocuments.map((doc, i) => `${i + 1}. ${doc}`).join("\n");
}

function Sops({ sops, isAdmin, runAction, api }) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [sopLinks, setSopLinks] = useState([]);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  
  function addSopLink() {
  const label = linkLabel.trim();
  const url = linkUrl.trim();

  if (!label || !url) {
    alert("Enter both a link label and URL.");
    return;
  }

  try {
    const parsed = new URL(url);

    if (!["http:", "https:"].includes(parsed.protocol)) {
      alert("Only HTTP and HTTPS links are allowed.");
      return;
    }

    setSopLinks((previous) => [...previous, { label, url }]);
    setLinkLabel("");
    setLinkUrl("");
  } catch {
    alert("Enter a valid website URL, including https://.");
  }
}

function removeSopLink(index) {
  setSopLinks((previous) => previous.filter((_, i) => i !== index));
}
  async function saveSop(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // const payload = { taskName: form.get("taskName"), description: form.get("description"), requiredDocuments: String(form.get("requiredDocuments") || "").split("\n").map((item) => item.trim()).filter(Boolean), applicationFee: Number(form.get("applicationFee") || 0) };
    const payload = { taskName: form.get("taskName"), description: form.get("description"), requiredDocuments: String(form.get("requiredDocuments") || "") .split("\n") .map((item) => item.trim()) .filter(Boolean), applicationFee: Number(form.get("applicationFee") || 0), links: sopLinks, };    const endpoint = editing ? `/api/sops/${editing._id}` : "/api/sops";
    const method = editing ? "PATCH" : "POST";
    if (await runAction(() => api(endpoint, { method, body: JSON.stringify(payload) }), editing ? "SOP updated." : "SOP added to the library.")) {
      setShowForm(false);
      setEditing(null);
    }
  }
  async function deleteSop(sop) {
    if (!window.confirm(`Delete the SOP "${sop.taskName}"? Tasks already created from it keep their checklists.`)) return;
    await runAction(() => api(`/api/sops/${sop._id}`, { method: "DELETE" }), "SOP deleted.");
  }
  return <div className="page-enter">
    <div className="page-heading heading-row"><div><div className="eyebrow">STANDARD OPERATING PROCEDURES</div><h1>SOP library</h1><p>Give every task a clear, repeatable checklist.</p></div>{isAdmin && <button className="button button-primary" onClick={() => { setEditing(null); setSopLinks([]); setLinkLabel(""); setLinkUrl(""); setShowForm(true); }}><span>＋</span> Create SOP</button>}</div>
    <div className="sop-grid">{sops.map((sop) => <article className="sop-card" key={sop._id}><div className="sop-card-top"><span className="sop-icon">▤</span><span className="mini-pill">{sop.requiredDocuments?.length || 0} documents</span></div><h3>{sop.taskName}</h3>{sop.description?.trim() && <p>{sop.description}</p>}<div className="sop-doc-list"><b>REQUIRED DOCUMENTS</b>{sop.requiredDocuments?.length ? <ul>{sop.requiredDocuments.map((doc) => <li key={doc}>{doc}</li>)}</ul> : <small>No required documents listed.</small>}</div><div className="sop-fee">Application fee: <b>₹{Number(sop.applicationFee || 0).toLocaleString("en-IN")}</b></div>{sop.links?.length > 0 && (
  <div className="sop-card-links">
    <b>USEFUL LINKS</b>
    <div className="sop-card-links-list">
      {sop.links.map((link, index) => (
        <a
          key={`${link.url}-${index}`}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          title={link.url}
        >
          ↗ {link.label}
        </a>
      ))}
    </div>
  </div>
)}
<div className="sop-share"><button type="button" className="share-button share-copy" onClick={async () => { try { await navigator.clipboard.writeText(sopMessage(sop)); alert("SOP details copied. Paste them into WhatsApp or email."); } catch { alert("Clipboard access is unavailable in this browser."); } }}>▣ Copy SOP</button><a className="share-button share-whatsapp" href={`https://wa.me/?text=${encodeURIComponent(whatsappMessage(sop))}`} target="_blank" rel="noopener noreferrer"><WhatsAppIcon /> WhatsApp</a><a className="share-button share-email" href={`mailto:?subject=${encodeURIComponent(sop.taskName)}&body=${encodeURIComponent(sopMessage(sop))}`}><MailIcon /> Email</a></div>{isAdmin && <div className="sop-admin-actions"><button className="button button-secondary button-small" onClick={() => { setEditing(sop); setSopLinks(sop.links || []); setLinkLabel(""); setLinkUrl(""); setShowForm(true); }}>✎ Edit SOP</button><button className="button button-danger button-small" onClick={() => deleteSop(sop)}>🗑 Delete</button></div>}</article>)}
      {!sops.length && <div className="empty-card"><span>▤</span><h3>Your SOP library is ready</h3><p>{isAdmin ? "Create your first standard procedure and document checklist." : "Your admin has not added any procedures yet."}</p></div>}</div>
    {showForm && <Modal title={editing ? "Edit standard procedure" : "Create standard procedure"} onClose={() => { setShowForm(false); setEditing(null); }}><form className="form-stack" onSubmit={saveSop}><label>Task type<input name="taskName" defaultValue={editing?.taskName || ""} placeholder="e.g. New account opening" required /></label><label>Procedure description<textarea name="description" defaultValue={editing?.description || ""} placeholder="Steps or guidance for staff" /></label><label>Application fee (₹)<input name="applicationFee" type="number" min="0" step="0.01" defaultValue={editing?.applicationFee || 0} /></label><label>
  Required documents <span className="label-note">One item per line</span>
  <textarea
    name="requiredDocuments"
    defaultValue={editing?.requiredDocuments?.join("\n") || ""}
    placeholder={"Proof of identity\nProof of address"}
    rows="5"
  />
</label>

{/* Useful Links - Optional */}
<div className="sop-links-editor">
  <div className="sop-links-heading">
    <b>Useful Links</b>
    <span className="label-note">Optional</span>
  </div>

  <div className="sop-link-input-row">
    <input
      value={linkLabel}
      onChange={(event) => setLinkLabel(event.target.value)}
      placeholder="Link label"
    />

    <input
      value={linkUrl}
      onChange={(event) => setLinkUrl(event.target.value)}
      placeholder="https://example.com"
      type="url"
    />

    <button
      type="button"
      className="button button-secondary button-small"
      onClick={addSopLink}
    >
      + Add
    </button>
  </div>

  {sopLinks.length > 0 && (
    <div className="sop-links-preview">
      {sopLinks.map((link, index) => (
        <div className="sop-link-preview-item" key={`${link.url}-${index}`}>
          <span>
            <b>{link.label}</b>
            <small>{link.url}</small>
          </span>
          <button
            type="button"
            className="text-button text-danger"
            onClick={() => removeSopLink(index)}
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  )}
</div>

<div className="form-actions">
  <button type="button" className="button button-secondary" onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</button><button className="button button-primary">{editing ? "Save changes" : "Save SOP"}</button></div></form></Modal>}
  </div>;
}


function ShareImages({ api, runAction }) {
  const [openMenu, setOpenMenu] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [recipient, setRecipient] = useState("");
  // const [consent, setConsent] = useState(false);

  function choose(kind, method) {
    setOpenMenu(null);
    setRecipient("");
    // setConsent(false);
    setDialog({ kind, method });
  }

  async function copyQrImage(kind) {
  try {
    if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error("Image clipboard is not supported by this browser.");
    const response = await fetch(`/api/share-image/${kind}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem("crm-token")}` } });
    if (!response.ok) throw new Error("QR image is not uploaded yet.");
    const blob = await response.blob();
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
    alert("QR image copied. Open WhatsApp or email and paste it.");
    setOpenMenu(null);
  } catch (error) { alert(error.message || "Could not copy the QR image. Use the existing share option instead."); }
}

async function submitShare(event) {
  event.preventDefault();
  if (!dialog) return;

  if (dialog.method === "whatsapp") {
    const phone = recipient.replace(/\D/g, "");

    if (!/^\d{8,15}$/.test(phone)) {
      alert("Enter a valid WhatsApp number with country code.");
      return;
    }

    const chatWindow = window.open("about:blank", "_blank");

    await runAction(async () => {
      const fileName = dialog.kind === "gpay"
        ? "Gpay.png"
        : "Whatsapp.png";

      const downloadKey = `officecrm-qr-downloaded-${dialog.kind}`;

      // Download only if it has not been downloaded before
      if (localStorage.getItem(downloadKey) !== "true") {
        const response = await fetch(
          `/api/share-image/${dialog.kind}`,
          {
            headers: {
              Authorization: `Bearer ${sessionStorage.getItem("crm-token")}`
            }
          }
        );

        if (!response.ok) {
          throw new Error("QR image is not uploaded yet.");
        }

        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = objectUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);

        // Remember the download
        localStorage.setItem(downloadKey, "true");
      }

      const label = dialog.kind === "gpay"
        ? "GPay QR code"
        : "WhatsApp QR code";

      const message = `Please find the ${label}.`;

      const whatsappUrl =
        `https://web.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(message)}`;

      if (chatWindow) {
        chatWindow.location.href = whatsappUrl;
      } else {
        window.open(whatsappUrl, "_blank");
      }

      setDialog(null);
    }, "Open WhatsApp Web and attach the saved QR image.");

    return;
  }

  const endpoint = `/api/share/${dialog.kind}/email`;

  const sent = await runAction(
    () => api(endpoint, {
      method: "POST",
      body: JSON.stringify({ email: recipient })
    }),
    "QR code email sent successfully."
  );

  if (sent) setDialog(null);
}



  const isWhatsApp = dialog?.method === "whatsapp";
  const dialogTitle = dialog
    ? `${dialog.kind === "gpay" ? "GPay" : "WhatsApp"} QR – ${isWhatsApp ? "WhatsApp" : "Email"}`
    : "";

  return (
    <>
      <div className="share-shortcuts">
        <div className="share-dropdown">
          <button type="button" className="share-shortcut" aria-expanded={openMenu === "whatsapp"}
            onClick={() => setOpenMenu(openMenu === "whatsapp" ? null : "whatsapp")}>
            <WhatsAppIcon /> WhatsApp QR <span className="share-chevron">⌄</span>
          </button>
          {openMenu === "whatsapp" && <div className="share-dropdown-menu">
            <button type="button" onClick={() => copyQrImage("whatsapp")}><span>▣</span> Copy QR image</button><button type="button" onClick={() => choose("whatsapp", "whatsapp")}><WhatsAppIcon /> Send through WhatsApp</button>
            <button type="button" onClick={() => choose("whatsapp", "email")}><MailIcon /> Send through Email</button>
          </div>}
        </div>

        <div className="share-dropdown">
          <button type="button" className="share-shortcut" aria-expanded={openMenu === "gpay"}
            onClick={() => setOpenMenu(openMenu === "gpay" ? null : "gpay")}>
            <span className="gpay-share-icon">▦</span> GPay QR <span className="share-chevron">⌄</span>
          </button>
          {openMenu === "gpay" && <div className="share-dropdown-menu">
            <button type="button" onClick={() => copyQrImage("gpay")}><span>▣</span> Copy QR image</button><button type="button" onClick={() => choose("gpay", "whatsapp")}><WhatsAppIcon /> Send through WhatsApp</button>
            <button type="button" onClick={() => choose("gpay", "email")}><MailIcon /> Send through Email</button>
          </div>}
        </div>
      </div>

      {dialog && <Modal title={dialogTitle} onClose={() => setDialog(null)}>
        <form className="form-stack" onSubmit={submitShare}>
          {isWhatsApp ? <>
            <label>Recipient WhatsApp number
              <input type="tel" value={recipient} onChange={event => setRecipient(event.target.value)}
                placeholder="e.g. 919876543210" autoComplete="tel" required />
              <span className="label-note">Include country code; enter digits only or use + before the country code.</span>
            </label>
            {/* <label className="share-consent">
              <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} required />
              The recipient has agreed to receive WhatsApp messages from this business.
            </label> */}
            {/* <p className="share-api-note">WhatsApp Cloud API can send a free-form image only while the 24-hour customer service window is open. For messages outside that window, configure an approved image-header message template in Meta.</p> */}
          </> : <>
            <label>Recipient email address
              <input type="email" value={recipient} onChange={event => setRecipient(event.target.value)}
                placeholder="customer@example.com" autoComplete="email" required />
            </label>
            <p className="share-api-note">The CRM will send the selected QR image as a real PNG attachment using your configured SMTP account.</p>
          </>}
          <div className="form-actions">
            <button type="button" className="button button-secondary" onClick={() => setDialog(null)}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={!recipient.trim()}>
              {isWhatsApp ? "Open WhatsApp Web" : "Send email with QR"}
            </button>
          </div>
        </form>
      </Modal>}
    </>
  );
}

function ApplicationDetails({ items, customers, api, runAction, isAdmin }) {
  const [applicationSearch, setApplicationSearch] = useState("");
  const filteredApplications = items.filter((item) => `${item.customer?.name || ""} ${item.customer?.customerCode || ""} ${item.applicationType || ""} ${item.applicationNumber || ""} ${item.userId || ""}`.toLowerCase().includes(applicationSearch.trim().toLowerCase()));
  const [name, setName] = useState(""); const [mobile, setMobile] = useState(""); const [selected, setSelected] = useState(null); const [applicationIsMobile, setApplicationIsMobile] = useState(false); const [applicationNumber, setApplicationNumber] = useState("");
  async function save(event) { event.preventDefault(); const formElement = event.currentTarget; const f = new FormData(formElement); const payload = { customerName: name.trim(), customerId: selected?._id, applicationType: f.get("applicationType"), applicationNumber, mobile: mobile.trim() || (applicationIsMobile ? applicationNumber.trim() : ""), applicationIsMobile, userId: f.get("userId"), password: f.get("password") }; if (await runAction(() => api("/api/application-credentials", { method:"POST", body:JSON.stringify(payload) }), "Application details saved.")) { formElement.reset(); setName(""); setMobile(""); setSelected(null); setApplicationIsMobile(false); setApplicationNumber(""); } }
  return <div className="page-enter"><div className="page-heading"><div className="eyebrow">CUSTOMER ACCESS RECORDS</div><h1>Customer Applications</h1><p>Keep customer application numbers and login details in one place.</p></div>
    <form className="form-stack credential-form" onSubmit={save}><CustomerLookup customers={customers} name={name} mobile={mobile} onNameChange={setName} onMobileChange={setMobile} selectedCustomer={selected} onSelect={setSelected} nameRequired />
      <label>Application type<input name="applicationType" placeholder="e.g. Passport, scholarship, service portal" /></label><div className="application-number-row"><label>Application number / Login ID / Mobile number<input name="applicationNumber" type="text" inputMode="text" value={applicationNumber} onChange={event => setApplicationNumber(event.target.value)} placeholder="Enter application number or mobile" /></label><div className="mobile-number-choice"><label><input type="radio" name="applicationNumberKind" checked={!applicationIsMobile} onChange={() => setApplicationIsMobile(false)} /> Application / Login ID</label><label><input type="radio" name="applicationNumberKind" checked={applicationIsMobile} onChange={() => setApplicationIsMobile(true)} /> Mobile number</label></div></div>{(applicationIsMobile || mobile.trim()) && (mobile || applicationNumber).replace(/\D/g, "").length >= 4 && <p className="selected-customer">Customer ID preview: {selected?.customerCode || previewCustomerCode(name, mobile || applicationNumber, customers)}</p>}<label>User ID<input name="userId" /></label><label>Password<input name="password" type="text" autoComplete="off" /></label><div className="form-actions"><button className="button button-primary">Save application details</button></div>
    </form>
    <div className="section-heading"><div><h2>Saved application details</h2><p>Search by customer, customer ID, application type, application number or user ID.</p></div><span className="result-count">{filteredApplications.length} of {items.length} records</span></div>
    <div className="toolbar"><div className="searchbox"><span>⌕</span><input value={applicationSearch} onChange={event => setApplicationSearch(event.target.value)} placeholder="Search customer, application, number or user ID" aria-label="Search customer applications" /></div></div>
    <div className="table-card"><table><thead><tr><th>CUSTOMER</th><th>CUSTOMER ID</th><th>APPLICATION TYPE</th><th>APPLICATION / LOGIN</th><th>USER ID</th><th>PASSWORD</th></tr></thead><tbody>{filteredApplications.map(item => <tr key={item._id}><td>{item.customer?.name || "—"}</td><td><span className="code">{item.customer?.customerCode || "—"}</span></td><td>{item.applicationType || "—"}</td><td>{item.applicationNumber || "—"}</td><td>{item.userId || "—"}</td><td>{item.password || "—"}</td></tr>)}{!filteredApplications.length && <EmptyRow colSpan={6} text={items.length ? "No applications match your search." : "No application details saved yet."}/>}</tbody></table></div>
  </div>;
}

function Documents({ documents, customers, api, runAction }) {
  const [selectedCustomer, setSelectedCustomer] = useState("");
  const [openFolders, setOpenFolders] = useState(() => new Set());
  const [query, setQuery] = useState("");
  async function uploadTo(customerId, file) {
    if (!file || !customerId) return false;
    return runAction(() => { const body = new FormData(); [...file].forEach(item => body.append("files", item)); return api(`/api/customers/${customerId}/documents`, { method: "POST", body }); }, "Document uploaded.");
  }
  async function upload(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (await uploadTo(selectedCustomer, formElement.elements.file.files)) formElement.reset();
  }
  async function fetchBlob(record, failMessage) {
    const response = await fetch(`/api/documents/${record._id}/download`, { headers: { Authorization: `Bearer ${sessionStorage.getItem("crm-token")}` } });
    if (!response.ok) { const result = await response.json().catch(() => ({})); throw new Error(result.error || failMessage); }
    return response.blob();
  }
  async function download(record) {
    const blob = await fetchBlob(record, "Could not download file.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = record.originalName;
    link.click();
    URL.revokeObjectURL(link.href);
  }
  async function viewFile(record) {
    const tab = window.open("about:blank", "_blank");
    if (!tab) throw new Error("Allow pop-ups for this site to view customer files.");
    try {
      const url = URL.createObjectURL(await fetchBlob(record, "Could not open file."));
      tab.location = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) { tab.close(); throw error; }
  }
  const folders = useMemo(() => {
    const map = new Map();
    customers.forEach((customer) => map.set(customer._id, { id: customer._id, name: customer.name, code: customer.customerCode, files: [] }));
    documents.forEach((item) => {
      const id = item.customer?._id || "unknown";
      if (!map.has(id)) map.set(id, { id, name: item.customer?.name || "Unknown customer", code: item.customer?.customerCode || "", files: [] });
      map.get(id).files.push(item);
    });
    const term = query.trim().toLowerCase();
    return [...map.values()]
      .filter((folder) => !term || `${folder.name} ${folder.code} ${folder.files.map((file) => file.originalName).join(" ")}`.toLowerCase().includes(term))
      .sort((x, y) => x.name.localeCompare(y.name));
  }, [customers, documents, query]);
  const toggleFolder = (id) => setOpenFolders((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  return <div className="page-enter">
    <div className="page-heading heading-row"><div><div className="eyebrow">CUSTOMER FILES</div><h1>Documents</h1><p>Each customer has their own folder. Open a folder to see every file inside it.</p></div></div>
    <form className="upload-panel" onSubmit={upload}><div className="upload-panel-copy"><span className="upload-illustration">↥</span><div><b>Add a customer document</b><p>PDF, JPG or PNG · up to 10 MB per file</p></div></div><select value={selectedCustomer} onChange={(event) => setSelectedCustomer(event.target.value)} required><option value="" disabled>Select customer</option>{customers.map((customer) => <option key={customer._id} value={customer._id}>{customer.customerCode} — {customer.name}</option>)}</select><label className="button button-primary upload-label">Choose file<input name="file" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required /></label><button className="button button-secondary">Upload</button></form>
    <div className="section-heading document-heading"><div><h2>Customer folders</h2><p>All users can view and upload customer files.</p></div><span className="result-count">{documents.length} files · {folders.length} folders</span></div>
    <div className="folder-tools"><div className="searchbox"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer name, ID or file name" /></div></div>
    <div className="folder-list">
      {folders.map((folder) => {
        const isOpen = openFolders.has(folder.id) || !!query.trim();
        return <section className={`folder-card ${isOpen ? "open" : ""}`} key={folder.id}>
          <button className="folder-head" onClick={() => toggleFolder(folder.id)} aria-expanded={isOpen}>
            <FolderIcon open={isOpen} />
            <span className="folder-title"><b>{folder.name}</b><small>{folder.code || "No customer ID"}</small></span>
            <span className="mini-pill">{folder.files.length} {folder.files.length === 1 ? "file" : "files"}</span>
            <span className="folder-chevron">{isOpen ? "▾" : "▸"}</span>
          </button>
          {isOpen && <>
            {folder.id !== "unknown" && <div className="folder-add"><label className="button button-secondary button-small upload-label">＋ Add file to this folder<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => { uploadTo(folder.id, event.target.files); event.target.value = ""; }} /></label></div>}
            <div className="table-card folder-files"><table><thead><tr><th>FILE</th><th>UPLOADED BY</th><th>DATE ADDED</th><th>SIZE</th><th></th></tr></thead><tbody>
              {folder.files.map((item) => <tr key={item._id}><td><div className="file-cell"><span className={`file-icon ${item.mimeType === "application/pdf" ? "pdf" : "image"}`}>{item.mimeType === "application/pdf" ? "PDF" : "IMG"}</span><span><b>{item.originalName}</b><small>{item.mimeType}</small></span></div></td><td>{item.uploadedBy?.name || "—"}</td><td>{fmtDate(item.createdAt)}</td><td>{formatBytes(item.size)}</td><td><div className="table-actions"><button className="button button-secondary button-small" onClick={() => runAction(() => viewFile(item), "Document opened in a new tab.")}>View</button><button className="button button-secondary button-small" onClick={() => runAction(() => download(item), "Download started.")}>↓ Download</button></div></td></tr>)}
              {!folder.files.length && <EmptyRow colSpan={5} text="This folder is empty. Add the first file above." />}
            </tbody></table></div>
          </>}
        </section>;
      })}
      {!folders.length && <div className="empty-card"><span>▧</span><h3>No folders found</h3><p>{query ? "No customer or file matches your search." : "Register a customer and their folder will appear here."}</p></div>}
    </div>
  </div>;
}

function Staff({ users, isSuperAdmin, api, runAction }) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  async function createUser(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await runAction(() => api("/api/users", { method: "POST", body: JSON.stringify({ name: form.get("name"), email: form.get("email"), role: form.get("role"), password: form.get("password") }) }), "Account created. The user must change their temporary password at first sign-in.")) setShowForm(false);
  }
  async function deleteUser(person) {
    if (!window.confirm(`Permanently delete ${person.name}'s account? This cannot be undone. (Deactivate only blocks sign-in.)`)) return;
    await runAction(() => api(`/api/users/${person.id}`, { method: "DELETE" }), "Account deleted.");
  }
  async function updateUser(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (await runAction(() => api(`/api/users/${editing.id}`, { method: "PATCH", body: JSON.stringify({ name: form.get("name") }) }), "Account updated.")) setEditing(null);
  }
  return <div className="page-enter">
    <div className="page-heading heading-row"><div><div className="eyebrow">PEOPLE & PERMISSIONS</div><h1>Admin & Staff</h1><p>Manage your team’s accounts and review sign-in activity.</p></div><button className="button button-primary" onClick={() => setShowForm(true)}><span>＋</span> Add account</button></div>
    <div className="table-card"><table><thead><tr><th>TEAM MEMBER</th><th>ROLE</th><th>LAST SIGN-IN</th><th>ACCOUNT</th><th></th></tr></thead><tbody>{users.map((person) => <tr key={person.id}><td><div className="person-cell"><span className="avatar avatar-tiny">{initials(person.name)}</span><span><b>{person.name}</b><small>{person.email}</small></span></div></td><td><span className={`role-pill role-${person.role}`}>{roleLabel(person.role)}</span></td><td>{fmtDate(person.lastLogin)}</td><td><span className={`status-badge ${person.active ? "status-active" : "status-inactive"}`}><i />{person.active ? "Active" : "Deactivated"}</span></td><td><button className="text-button" onClick={() => setEditing(person)}>Edit</button><button className="text-button" onClick={() => runAction(() => api(`/api/users/${person.id}`, { method: "PATCH", body: JSON.stringify({ active: !person.active }) }), person.active ? "Account deactivated." : "Account reactivated.")}>{person.active ? "Deactivate" : "Reactivate"}</button><button className="text-button text-danger" onClick={() => deleteUser(person)}>Delete</button></td></tr>)}
      {!users.length && <EmptyRow colSpan={5} text="Add a team account to get started." />}
    </tbody></table></div>
    {editing && <Modal title="Edit account" onClose={() => setEditing(null)}><form className="form-stack" onSubmit={updateUser}><label>Full name<input name="name" defaultValue={editing.name} required /></label><p className="field-note">Account email and role cannot be changed here.</p><div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setEditing(null)}>Cancel</button><button className="button button-primary">Save changes</button></div></form></Modal>}
    {showForm && <Modal title="Create a team account" onClose={() => setShowForm(false)}><form className="form-stack" onSubmit={createUser}><label>Full name<input name="name" placeholder="Team member name" required /></label><label>Username<input name="email" type="text" placeholder="Enter Username" required /></label>{isSuperAdmin && <label>Account role<select name="role"><option value="staff">Staff</option><option value="admin">Admin</option></select></label>}<label>Temporary password<input name="password" type="password" minLength="6" placeholder="At least 6 characters" required /><span className="field-note">They’ll be required to set a new password on first sign-in.</span></label><div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setShowForm(false)}>Cancel</button><button className="button button-primary">Create account</button></div></form></Modal>}
  </div>;
}

function Activity({ logs }) {
  return <div className="page-enter">
    <div className="page-heading"><div className="eyebrow">SUPER ADMIN VIEW</div><h1>Audit activity</h1><p>Review administrative and customer-record actions across your office.</p></div>
    <div className="activity-feed">{logs.map((log) => <div className="activity-item" key={log._id}><span className="activity-mark">◷</span><div><b>{log.actor?.name || "System"} <span className="activity-action">{log.action.replaceAll("_", " ")}</span></b><p>{log.targetType}{log.details ? ` · ${log.details}` : ""}</p></div><time>{fmtDate(log.createdAt)}</time></div>)}{!logs.length && <div className="empty-card"><p>Audit events will appear here as your team works.</p></div>}</div>
  </div>;
}

function Transactions({ api, isAdmin }) {
  const localDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const [day, setDay] = useState(() => localDay(new Date()));
  const [items, setItems] = useState([]);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    if (!day) return;
    const from = new Date(`${day}T00:00:00`);
    const to = new Date(from); to.setDate(to.getDate() + 1);
    try {
      const result = await api(`/api/transactions?from=${from.toISOString()}&to=${to.toISOString()}`);
      setItems(result.items); setMessage("");
    } catch (error) { setMessage(error.message); }
  }, [api, day]);
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 10000);
    return () => window.clearInterval(timer);
  }, [load]);
  async function remove(item) {
    if (!window.confirm(`Delete the entry for ${item.name} (₹${item.amount})?`)) return;
    try { await api(`/api/transactions/${item._id}`, { method: "DELETE" }); await load(); } catch (error) { setMessage(error.message); }
  }
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  return <div className="page-enter">
    <div className="page-heading"><h1>Today's Transactions</h1><p>Amounts received, saved from the quick entry popup.</p></div>
    {message && <div className="alert alert-error"><span>{message}</span></div>}
    <div className="section-heading"><div><h2>₹{total.toLocaleString("en-IN")} received</h2><p>{items.length} {items.length === 1 ? "entry" : "entries"}</p></div><input className="day-picker" type="date" aria-label="Show entries for" value={day} onChange={(event) => setDay(event.target.value)} /></div>
    <div className="table-card"><table><thead><tr><th>TIME</th><th>CUSTOMER</th><th>CUSTOMER ID</th><th>MOBILE</th><th>REASON</th><th>AMOUNT</th><th>STAFF</th>{isAdmin && <th></th>}</tr></thead>
      <tbody>{items.map((item) => <tr key={item._id}><td>{new Date(item.createdAt).toLocaleTimeString([], { timeStyle: "short" })}</td><td>{item.name}</td><td><span className="code">{item.customerCode}</span></td><td>{item.mobile || "—"}</td><td>{item.reason || "—"}</td><td>₹{item.amount.toLocaleString("en-IN")}</td><td>{item.createdBy?.name || "—"}</td>{isAdmin && <td><button className="button button-secondary" onClick={() => remove(item)}>Delete</button></td>}</tr>)}
        {!items.length && <EmptyRow colSpan={isAdmin ? 8 : 7} text="No amounts saved for this date." />}</tbody></table></div>
  </div>;
}

function PasswordDialog({ api, onComplete }) {
  const [message, setMessage] = useState("");
  async function submit(event) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    try {
      await api("/api/auth/password", { method: "PATCH", body: JSON.stringify({ password }) });
      onComplete();
    } catch (error) { setMessage(error.message); }
  }
  return <div className="modal-backdrop"><section className="modal-card"><div className="modal-header"><div><div className="eyebrow">ACCOUNT SECURITY</div><h2>Set a new password</h2><p>Your administrator created a temporary password. Choose a new one to continue.</p></div></div>{message && <div className="alert alert-error">{message}</div>}<form className="form-stack" onSubmit={submit}><label>New password<input type="password" name="password" minLength="6" autoComplete="new-password" placeholder="Enter a new password" required /></label><button className="button button-primary button-wide">Update password</button></form></section></div>;
}

function ProfileMenu({ user, prefs, setPrefs, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (event.type === "keydown" ? event.key === "Escape" : !ref.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("touchstart", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const today = new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const step = (delta) => setPrefs((value) => ({ ...value, scale: Math.min(1.8, Math.max(0.9, Math.round((value.scale + delta) * 100) / 100)) }));
  return <div className="profile-menu" ref={ref}>
    <button className="signout-button" onClick={onLogout} title="Sign out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></svg>Sign out</button>
    <button className="avatar avatar-button" aria-haspopup="true" aria-expanded={open} title="My account" onClick={() => setOpen((value) => !value)}>{initials(user.name)}</button>
    {open && <div className="profile-card" role="dialog" aria-label="My account">
      <div className="profile-card-head"><div className="avatar avatar-large">{initials(user.name)}</div><div><b>{user.name}</b><span className={`role-pill role-${user.role}`}>{roleLabel(user.role)}</span></div></div>
      <dl className="profile-details">
        <div><dt>Full name</dt><dd>{user.name}</dd></div>
        <div><dt>Username</dt><dd>{user.email}</dd></div>
        <div><dt>Current date</dt><dd>{today}</dd></div>
      </dl>
      <div className="profile-prefs">
        <div className="pref-row"><span>Text size</span><span className="size-controls"><button onClick={() => step(-0.1)} disabled={prefs.scale <= 0.9} aria-label="Smaller text">A−</button><span>{Math.round(prefs.scale * 100)}%</span><button onClick={() => step(0.1)} disabled={prefs.scale >= 1.8} aria-label="Larger text">A+</button></span></div>
        <div className="pref-row"><span>Dark mode</span><label className="theme-toggle"><input type="checkbox" checked={!!prefs.dark} onChange={event => setPrefs(value => ({ ...value, dark: event.target.checked }))} /> <span>{prefs.dark ? "On" : "Off"}</span></label></div>
        <div className="pref-row"><span>Font style</span><select value={prefs.font} onChange={(event) => setPrefs((value) => ({ ...value, font: event.target.value }))}>{Object.keys(fontOptions).map((name) => <option key={name}>{name}</option>)}</select></div>
      </div>
      <button className="button button-secondary button-wide" onClick={onLogout}>Sign out</button>
    </div>}
  </div>;
}
function WhatsAppIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" /></svg>; }
function MailIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3" fill="#fff" stroke="#d93025" strokeWidth="1.8" /><path d="M3 7l9 6.5L21 7" fill="none" stroke="#d93025" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function FolderIcon({ open }) { return <svg className="folder-icon" viewBox="0 0 32 26" aria-hidden="true"><path d="M2 5a3 3 0 0 1 3-3h7l3 3h12a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill={open ? "#f6b94a" : "#f9c95f"} /><path d="M2 10a3 3 0 0 1 3-3h22a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill={open ? "#f2a928" : "#f5b93d"} /></svg>; }

function Modal({ title, onClose, children }) {
  useEffect(() => { function escape(event) { if (event.key === "Escape") onClose(); } window.addEventListener("keydown", escape); return () => window.removeEventListener("keydown", escape); }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card"><div className="modal-header"><div><div className="eyebrow">OFFICE CRM</div><h2>{title}</h2></div><button className="icon-button close-button" onClick={onClose}>×</button></div>{children}</section></div>;
}
function EmptyRow({ colSpan, text }) { return <tr><td colSpan={colSpan} className="empty-cell">{text}</td></tr>; }
function roleLabel(role) { return ({ superadmin: "Super admin", admin: "Admin", staff: "Staff" })[role] || role; }
function initials(name = "") { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join(""); }
function timeGreeting() { const hour = new Date().getHours(); return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"; }
function formatBytes(bytes = 0) { if (bytes < 1024) return `${bytes} B`; if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`; return `${(bytes / (1024 * 1024)).toFixed(1)} MB`; }
