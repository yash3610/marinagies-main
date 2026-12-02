import { useEffect, useMemo, useState } from "react";
import {
    AlertTriangle,
    CheckCircle2,
    Clock3,
    Database,
    Edit3,
    Eye,
    EyeOff,
    KeyRound,
    Radar,
    Save,
    Settings as SettingsIcon,
    ShieldCheck,
    User,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import api from "../services/api";

const DRIFT_FIELDS = [
    ["windowHours", "Drift window", "hours"],
    ["minimumSamples", "Minimum samples", "samples"],
    ["minimumDurationMinutes", "Minimum duration", "minutes"],
    ["minimumNetDriftMeters", "Net drift", "metres"],
    ["minimumSlopeMetersPerHour", "Drift slope", "m / hour"],
];

const formatRole = (role) => role
    ? role.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase())
    : "Not assigned";

const formatDateTime = (value) => {
    if (!value) return "Not refreshed";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Not refreshed" : date.toLocaleString();
};

const Settings = () => {
    const { user, hasPermission, refreshUser } = useAuth();
    const canManage = hasPermission("vessels:manage");
    const [ghostTrace, setGhostTrace] = useState(null);
    const [baselines, setBaselines] = useState([]);
    const [message, setMessage] = useState("");
    const [messageTone, setMessageTone] = useState("info");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [activeSection, setActiveSection] = useState("account");
    const [profileEditing, setProfileEditing] = useState(false);
    const [profileSaving, setProfileSaving] = useState(false);
    const [passwordVisible, setPasswordVisible] = useState({ current: false, next: false, confirm: false });
    const [profileForm, setProfileForm] = useState({ name: "", email: "", currentPassword: "", newPassword: "", confirmPassword: "" });

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            try {
                const response = await api.get("/ghosttrace/config");
                setGhostTrace(response.data.policy);
                setBaselines(response.data.baselines || []);
            } catch (error) {
                setMessageTone("error");
                setMessage(error.response?.data?.message || "GhostTrace configuration could not be loaded");
            } finally {
                setLoading(false);
            }
        };
        load();
    }, []);

    const initials = useMemo(() => (user?.name || "MarineAegis Administrator")
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase(), [user?.name]);

    const updateThreshold = (type, value) => setGhostTrace((current) => ({
        ...current,
        classThresholds: { ...current.classThresholds, [type]: Number(value) },
    }));

    const updateDrift = (key, value) => setGhostTrace((current) => ({
        ...current,
        slowDrift: { ...current.slowDrift, [key]: Number(value) },
    }));

    const saveGhostTrace = async () => {
        setSaving(true);
        setMessage("");
        try {
            const response = await api.put("/ghosttrace/config", {
                classThresholds: ghostTrace.classThresholds,
                slowDrift: ghostTrace.slowDrift,
            });
            setGhostTrace(response.data.policy);
            setMessageTone("success");
            setMessage(response.data.message || "Detection policy saved successfully");
        } catch (error) {
            setMessageTone("error");
            setMessage(error.response?.data?.message || "Configuration update failed");
        } finally {
            setSaving(false);
        }
    };

    const saveProfile = async (event) => {
        event.preventDefault();
        setMessage("");
        if (profileForm.newPassword && profileForm.newPassword !== profileForm.confirmPassword) {
            setMessageTone("error");
            setMessage("New passwords do not match");
            return;
        }
        setProfileSaving(true);
        try {
            const response = await api.patch("/auth/profile", profileForm);
            await refreshUser();
            setMessageTone("success");
            setMessage(response.data?.message || "Profile updated successfully");
            setProfileEditing(false);
        } catch (error) {
            setMessageTone("error");
            setMessage(error.response?.data?.message || "Profile update failed");
        } finally {
            setProfileSaving(false);
        }
    };

    const cancelProfileEdit = () => {
        setProfileEditing(false);
        setProfileForm({ name: user?.name || "", email: user?.email || "", currentPassword: "", newPassword: "", confirmPassword: "" });
    };

    const startProfileEdit = () => {
        setProfileForm({ name: user?.name || "", email: user?.email || "", currentPassword: "", newPassword: "", confirmPassword: "" });
        setPasswordVisible({ current: false, next: false, confirm: false });
        setProfileEditing(true);
    };

    const inputClass = "h-11 w-full rounded-xl border border-[#355465] bg-[#071421] px-3.5 text-sm font-medium text-slate-100 outline-none transition hover:border-[#477084] focus:border-cyan-300/60 focus:ring-2 focus:ring-cyan-400/10 disabled:cursor-not-allowed disabled:opacity-50";

    return (
        <div className="mx-auto max-w-[1600px] space-y-6 pb-8">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3.5">
                    <div className="grid h-12 w-12 place-items-center rounded-2xl border border-cyan-300/20 bg-cyan-400/10 shadow-[0_0_28px_rgba(34,211,238,.08)]">
                        <SettingsIcon className="h-5 w-5 text-cyan-300" />
                    </div>
                    <div>
                        <p className="text-[11px] font-medium uppercase tracking-[.2em] text-cyan-400/70">System configuration</p>
                        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">Platform settings</h1>
                        <p className="mt-1 text-sm text-slate-400">Account, session security and adaptive detection policy</p>
                    </div>
                </div>
                <div className="inline-flex w-fit items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] px-3.5 py-2 text-xs font-medium text-emerald-300">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,.6)]" />
                    Configuration service online
                </div>
            </header>

            <nav aria-label="Settings sections" className="flex w-full max-w-xl rounded-2xl border border-[#294251] bg-[#081522] p-1.5 shadow-[0_12px_35px_rgba(0,0,0,.16)]">
                <button type="button" onClick={() => setActiveSection("account")} className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold transition ${activeSection === "account" ? "bg-[#153247] text-white shadow-[0_8px_24px_rgba(0,0,0,.22)]" : "text-slate-400 hover:bg-white/[0.03] hover:text-slate-200"}`}>
                    <User className="h-4 w-4" /> Account & security
                </button>
                <button type="button" onClick={() => setActiveSection("detection")} className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold transition ${activeSection === "detection" ? "bg-gradient-to-r from-cyan-400/20 to-blue-500/10 text-cyan-100 shadow-[0_8px_24px_rgba(0,0,0,.22)] ring-1 ring-cyan-300/20" : "text-slate-400 hover:bg-white/[0.03] hover:text-slate-200"}`}>
                    <Radar className="h-4 w-4" /> GhostTrace policy
                </button>
            </nav>

            {activeSection === "account" && <div className="settings-overview">
                <section className="overflow-hidden rounded-2xl border border-[#294251] bg-[#0c1b2a] shadow-[0_18px_50px_rgba(0,0,0,.16)]">
                    <div className="flex items-center justify-between gap-4 border-b border-[#294251] bg-[#102333] px-5 py-4">
                        <div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-400/10 text-cyan-300"><User className="h-4 w-4" /></div>
                        <div><h2 className="text-sm font-semibold text-white">Account profile</h2><p className="mt-0.5 text-[11px] text-slate-400">Current authenticated operator</p></div></div>
                        {!profileEditing && <button type="button" onClick={startProfileEdit} className="inline-flex h-9 items-center gap-2 rounded-xl border border-cyan-300/20 bg-cyan-400/[0.07] px-3 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-400/[0.12]"><Edit3 className="h-3.5 w-3.5" />Edit profile</button>}
                    </div>
                    {!profileEditing ? <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
                        <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-cyan-300/20 bg-gradient-to-br from-cyan-400/20 to-blue-500/10 text-lg font-semibold text-cyan-200">{initials}</div>
                        <dl className="grid min-w-0 flex-1 gap-4 sm:grid-cols-2">
                            <Info label="Full name" value={user?.name || "Not available"} />
                            <Info label="Platform role" value={formatRole(user?.role)} />
                            <div className="sm:col-span-2"><Info label="Email address" value={user?.email || "Not available"} /></div>
                        </dl>
                    </div> : <form onSubmit={saveProfile} className="space-y-5 p-5">
                        <div className="settings-profile-fields">
                            <ProfileField label="Full name"><input required maxLength="100" value={profileForm.name} onChange={(event) => setProfileForm((current) => ({ ...current, name: event.target.value }))} className={inputClass} /></ProfileField>
                            <ProfileField label="Email address"><input required type="email" maxLength="254" value={profileForm.email} onChange={(event) => setProfileForm((current) => ({ ...current, email: event.target.value }))} className={inputClass} /></ProfileField>
                        </div>
                        <div className="rounded-xl border border-[#294251] bg-[#081522] p-4">
                            <div className="mb-4"><p className="text-xs font-semibold text-slate-100">Security verification</p><p className="mt-1 text-[11px] text-slate-400">Current password is required when changing email or password. Leave new password empty to keep it unchanged.</p></div>
                            <div className="space-y-3">
                                <ProfileField label="Current password"><PasswordInput visible={passwordVisible.current} value={profileForm.currentPassword} onChange={(value) => setProfileForm((current) => ({ ...current, currentPassword: value }))} onToggle={() => setPasswordVisible((current) => ({ ...current, current: !current.current }))} inputClass={inputClass} autoComplete="current-password" /></ProfileField>
                                <div className="settings-profile-fields">
                                    <ProfileField label="New password"><PasswordInput visible={passwordVisible.next} value={profileForm.newPassword} onChange={(value) => setProfileForm((current) => ({ ...current, newPassword: value }))} onToggle={() => setPasswordVisible((current) => ({ ...current, next: !current.next }))} inputClass={inputClass} autoComplete="new-password" /></ProfileField>
                                    <ProfileField label="Confirm new password"><PasswordInput visible={passwordVisible.confirm} value={profileForm.confirmPassword} onChange={(value) => setProfileForm((current) => ({ ...current, confirmPassword: value }))} onToggle={() => setPasswordVisible((current) => ({ ...current, confirm: !current.confirm }))} inputClass={inputClass} autoComplete="new-password" /></ProfileField>
                                </div>
                            </div>
                        </div>
                        <div className="flex justify-end gap-3"><button type="button" disabled={profileSaving} onClick={cancelProfileEdit} className="h-10 rounded-xl border border-[#355465] px-4 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.04]">Cancel</button><button type="submit" disabled={profileSaving} className="inline-flex h-10 min-w-32 items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-[#04131d] transition hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-60">{profileSaving && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-900/30 border-t-slate-900" />}{profileSaving ? "Saving..." : "Save profile"}</button></div>
                    </form>}
                </section>

                <section className="overflow-hidden rounded-2xl border border-[#294251] bg-[#0c1b2a] shadow-[0_18px_50px_rgba(0,0,0,.16)]">
                    <div className="flex items-center gap-3 border-b border-[#294251] bg-[#102333] px-5 py-4">
                        <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-400/10 text-emerald-300"><ShieldCheck className="h-4 w-4" /></div>
                        <div><h2 className="text-sm font-semibold text-white">Session security</h2><p className="mt-0.5 text-[11px] text-slate-400">Protection applied to this dashboard session</p></div>
                    </div>
                    <div className="grid gap-3 p-5 sm:grid-cols-3">
                        <SecurityState icon={CheckCircle2} label="Authentication" value="Verified" tone="emerald" />
                        <SecurityState icon={Clock3} label="Session expiry" value="Automatic" tone="cyan" />
                        <SecurityState icon={KeyRound} label="Access policy" value={canManage ? "Manager scope" : "Restricted scope"} tone="indigo" />
                    </div>
                    <p className="border-t border-[#294251] px-5 py-3 text-[11px] leading-relaxed text-slate-400">For security, the session expires after inactivity. Always sign out before leaving a shared device.</p>
                </section>
            </div>}

            {message && (
                <div role="status" className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm ${messageTone === "error" ? "border-red-400/25 bg-red-400/[0.07] text-red-200" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200"}`}>
                    {messageTone === "error" ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
                    {message}
                </div>
            )}

            {activeSection === "detection" && loading && <SettingsSkeleton />}

            {activeSection === "detection" && !loading && ghostTrace && (
                <section className="overflow-hidden rounded-2xl border border-[#294251] bg-[#0c1b2a] shadow-[0_20px_60px_rgba(0,0,0,.18)]">
                    <div className="flex flex-col gap-4 border-b border-[#294251] bg-[#102333] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3">
                            <div className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/10 text-cyan-300"><Radar className="h-5 w-5" /></div>
                            <div><h2 className="text-base font-semibold text-white">GhostTrace adaptive detection</h2><p className="mt-1 text-xs text-slate-400">Vessel-class thresholds, 90-day baselines and cumulative drift controls</p></div>
                        </div>
                        <div className="flex items-center gap-3">
                            {!canManage && <span className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[11px] text-amber-200">Read-only access</span>}
                            {canManage && (
                                <button disabled={saving} onClick={saveGhostTrace} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-cyan-300/25 bg-cyan-400/10 px-4 text-xs font-semibold text-cyan-200 transition hover:border-cyan-300/45 hover:bg-cyan-400/15 disabled:cursor-wait disabled:opacity-50">
                                    {saving ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-cyan-200/30 border-t-cyan-200" /> : <Save className="h-4 w-4" />}
                                    {saving ? "Saving policy..." : "Save detection policy"}
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="space-y-7 p-5 sm:p-6">
                        <SettingsGroup title="Vessel-class confidence thresholds" description="Minimum confidence required before GhostTrace raises a spoofing alert.">
                            <div className="settings-threshold-grid">
                                {Object.entries(ghostTrace.classThresholds || {}).filter(([type]) => !type.startsWith("$")).map(([type, value]) => (
                                    <label key={type} className="rounded-xl border border-[#294251] bg-[#081522] p-4 transition hover:border-[#3b6073]">
                                        <span className="block text-[11px] font-medium uppercase tracking-[.12em] text-slate-400">{type.replaceAll("_", " ")}</span>
                                        <div className="mt-3 flex items-center gap-3">
                                            <input disabled={!canManage} type="number" min="0.5" max="0.95" step="0.01" value={value} onChange={(event) => updateThreshold(type, event.target.value)} className={inputClass} />
                                            <span className="rounded-lg bg-cyan-400/[0.07] px-2.5 py-2 text-[11px] font-medium text-cyan-300">score</span>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        </SettingsGroup>

                        <SettingsGroup title="Slow-drift detection" description="Controls for cumulative position changes that stay below immediate alert thresholds.">
                            <div className="settings-drift-grid">
                                {DRIFT_FIELDS.map(([key, label, unit]) => (
                                    <label key={key} className="block">
                                        <span className="mb-2 block text-[11px] font-medium text-slate-300">{label}</span>
                                        <div className="relative">
                                            <input disabled={!canManage} type="number" value={ghostTrace.slowDrift?.[key] ?? ""} onChange={(event) => updateDrift(key, event.target.value)} className={`${inputClass} pr-20`} />
                                            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">{unit}</span>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        </SettingsGroup>

                        <SettingsGroup title="90-day vessel baselines" description="Telemetry coverage used by adaptive drift analysis." icon={Database}>
                            <div className="overflow-x-auto rounded-xl border border-[#294251]">
                                <table className="w-full min-w-[42rem] border-collapse text-left">
                                    <thead className="bg-[#081522] text-[10px] font-medium uppercase tracking-[.12em] text-slate-500"><tr><th className="px-4 py-3 font-medium">Vessel</th><th className="px-4 py-3 font-medium">Samples</th><th className="px-4 py-3 font-medium">Baseline state</th><th className="px-4 py-3 font-medium">Last refreshed</th></tr></thead>
                                    <tbody>
                                        {!baselines.length ? (
                                            <tr><td colSpan="4" className="px-4 py-10 text-center text-sm text-slate-500">Baselines will appear after telemetry is processed.</td></tr>
                                        ) : baselines.map((baseline) => (
                                            <tr key={baseline._id} className="border-t border-[#294251]/70 text-xs transition hover:bg-white/[0.02]">
                                                <td className="px-4 py-3.5 font-medium text-slate-100">{baseline.vessel?.name || "Unknown vessel"}</td>
                                                <td className="px-4 py-3.5 font-mono text-slate-300">{Number(baseline.sampleCount || 0).toLocaleString()}</td>
                                                <td className="px-4 py-3.5"><span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold ${baseline.minimumSamplesMet ? "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300" : "border-amber-400/20 bg-amber-400/[0.07] text-amber-300"}`}>{baseline.minimumSamplesMet ? "READY" : "LEARNING"}</span></td>
                                                <td className="px-4 py-3.5 text-slate-400">{formatDateTime(baseline.refreshedAt)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </SettingsGroup>
                    </div>
                </section>
            )}
        </div>
    );
};

const Info = ({ label, value }) => (
    <div className="min-w-0"><dt className="text-[10px] font-medium uppercase tracking-[.12em] text-slate-500">{label}</dt><dd className="mt-1.5 truncate text-sm font-medium text-slate-100" title={value}>{value}</dd></div>
);

const ProfileField = ({ label, children }) => (
    <label className="block"><span className="mb-2 block text-[10px] font-medium uppercase tracking-[.12em] text-slate-400">{label}</span>{children}</label>
);

const PasswordInput = ({ visible, value, onChange, onToggle, inputClass, autoComplete }) => (
    <div className="relative">
        <input type={visible ? "text" : "password"} value={value} minLength={value ? 10 : undefined} maxLength="128" autoComplete={autoComplete} placeholder={autoComplete === "current-password" ? "Required for sensitive changes" : "At least 10 characters"} onChange={(event) => onChange(event.target.value)} className={`${inputClass} pr-11`} />
        <button type="button" onClick={onToggle} aria-label={visible ? "Hide password" : "Show password"} className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.05] hover:text-slate-200">{visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
    </div>
);

const SecurityState = ({ icon: Icon, label, value, tone }) => {
    const tones = { emerald: "bg-emerald-400/10 text-emerald-300", cyan: "bg-cyan-400/10 text-cyan-300", indigo: "bg-indigo-400/10 text-indigo-300" };
    return <div className="rounded-xl border border-[#294251] bg-[#081522] p-3.5"><div className={`grid h-8 w-8 place-items-center rounded-lg ${tones[tone]}`}><Icon className="h-4 w-4" /></div><p className="mt-3 text-[10px] uppercase tracking-[.1em] text-slate-500">{label}</p><p className="mt-1 text-xs font-semibold text-slate-100">{value}</p></div>;
};

const SettingsGroup = ({ title, description, icon: Icon, children }) => (
    <div><div className="mb-4 flex items-start gap-2.5">{Icon && <Icon className="mt-0.5 h-4 w-4 text-cyan-300" />}<div><h3 className="text-sm font-semibold text-slate-100">{title}</h3><p className="mt-1 text-[11px] text-slate-400">{description}</p></div></div>{children}</div>
);

const SettingsSkeleton = () => (
    <div className="animate-pulse rounded-2xl border border-[#294251] bg-[#0c1b2a] p-6"><div className="h-5 w-64 rounded bg-slate-700/40" /><div className="mt-6 grid gap-3 sm:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="h-28 rounded-xl bg-slate-800/50" />)}</div></div>
);

export default Settings;
