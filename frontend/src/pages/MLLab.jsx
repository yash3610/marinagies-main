import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Beaker, BrainCircuit, CheckCircle2, Clock3, Cpu, Play, RefreshCw, RotateCcw, ShieldCheck, Ship, XCircle } from "lucide-react";
import DarkSelect from "../components/ui/DarkSelect";
import api from "../services/api";
import { useAuth } from "../hooks/useAuth";

const metric = (value) => value == null ? "--" : `${(Number(value) * 100).toFixed(1)}%`;
const dateTime = (value) => value ? new Date(value).toLocaleString() : "--";
const inputClass = "h-11 w-full rounded-xl border border-[#355465] bg-[#091827] px-3 text-sm text-slate-100 outline-none focus:border-teal-300/50";
const statusClass = (status) => status === "ACTIVE" || status === "PASSED" || status === "APPLIED"
    ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300"
    : status === "VALIDATED" || status === "PENDING"
        ? "border-teal-300/25 bg-teal-400/10 text-teal-200"
        : "border-amber-400/25 bg-amber-400/10 text-amber-300";

const MLLab = () => {
    const { hasPermission } = useAuth();
    const canManage = hasPermission("fleet-learning:manage");
    const [runs, setRuns] = useState([]);
    const [models, setModels] = useState([]);
    const [deployments, setDeployments] = useState([]);
    const [modules, setModules] = useState([]);
    const [module, setModule] = useState("GHOSTTRACE");
    const [engine, setEngine] = useState("NODE");
    const [datasetSource, setDatasetSource] = useState("SIMULATED");
    const [observations, setObservations] = useState([]);
    const [observationCounts, setObservationCounts] = useState({});
    const [pythonHealth, setPythonHealth] = useState({ configured: false, available: false });
    const [sampleCount, setSampleCount] = useState("800");
    const [seed, setSeed] = useState("1701");
    const [selectedModelId, setSelectedModelId] = useState("");
    const [features, setFeatures] = useState({});
    const [prediction, setPrediction] = useState(null);
    const [busy, setBusy] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const load = useCallback(async () => {
        setLoading(true);
        const [overview, health, observationResult] = await Promise.allSettled([
            api.get("/intelligence"),
            api.get("/intelligence/ml/health"),
            api.get("/intelligence/ml/observations", { params: { module } }),
        ]);
        if (overview.status === "fulfilled") {
            const data = overview.value.data || {};
            const trained = (data.models || []).filter((item) => item.learningType === "TRAINED_MODEL");
            setRuns(data.trainingRuns || []);
            setModels(trained);
            setDeployments(data.deployments || []);
            setModules(data.mlModules || []);
            setModule((current) => data.mlModules?.includes(current) ? current : data.mlModules?.[0] || "GHOSTTRACE");
            setSelectedModelId((current) => trained.some((item) => item._id === current) ? current : trained[0]?._id || "");
            setError("");
        } else {
            setError(overview.reason?.response?.data?.message || "Could not load training runs and model registry.");
        }
        setPythonHealth(health.status === "fulfilled" ? health.value.data : { configured: false, available: false });
        if (observationResult.status === "fulfilled") {
            setObservations(observationResult.value.data?.observations || []);
            setObservationCounts(observationResult.value.data?.counts || {});
        } else {
            setObservations([]);
            setObservationCounts({});
        }
        setLoading(false);
    }, [module]);

    useEffect(() => {
        const timer = window.setTimeout(load, 0);
        return () => window.clearTimeout(timer);
    }, [load]);

    const selectedModel = useMemo(() => models.find((item) => item._id === selectedModelId) || null, [models, selectedModelId]);
    const modelDeployments = useMemo(() => deployments.filter((item) => item.modelKey === selectedModel?.modelKey), [deployments, selectedModel]);
    const featureNames = selectedModel?.artifact?.featureNames || [];

    const perform = async (key, request, fallback) => {
        setBusy(key);
        setError("");
        setMessage("");
        try {
            const response = await request();
            setMessage(response.data?.message || fallback);
            if (response.data?.model?._id) setSelectedModelId(response.data.model._id);
            await load();
        } catch (requestError) {
            setError(requestError.response?.data?.message || requestError.message || "Operation failed.");
        } finally {
            setBusy("");
        }
    };

    const train = () => {
        const count = Number(sampleCount);
        const numericSeed = Number(seed);
        if (!Number.isInteger(count) || count < 100 || count > 5000) return setError("Samples must be a whole number from 100 to 5000.");
        if (!Number.isSafeInteger(numericSeed) || seed === "") return setError("Seed must be a whole number.");
        if (engine === "PYTHON" && !pythonHealth.available) return setError("Start and configure the Python ML service first, or choose Node baseline.");
        perform("train", () => api.post("/intelligence/ml/train", { module, engine, datasetSource, sampleCount: count, seed: numericSeed }), "Training finished.");
    };

    const preview = async () => {
        if (!selectedModel || !featureNames.length) return;
        const values = Object.fromEntries(featureNames.map((name) => [name, Number(features[name] ?? 0)]));
        if (Object.values(values).some((value) => !Number.isFinite(value) || value < 0 || value > 1)) return setError("Inference features must be numbers from 0 to 1.");
        setBusy("infer");
        setError("");
        setPrediction(null);
        try {
            const response = await api.post(`/intelligence/ml/models/${selectedModel._id}/infer`, { features: values });
            setPrediction(response.data);
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Inference preview failed.");
        } finally {
            setBusy("");
        }
    };

    return <div className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-300/25 bg-teal-400/10 text-teal-300"><BrainCircuit className="h-5 w-5" /></span>
                <div><h1 className="text-2xl font-semibold text-white">ML Training Lab</h1><p className="mt-1 text-sm text-slate-400">Train, evaluate, inspect and deploy maritime detection models</p></div>
            </div>
            <button type="button" disabled={loading || Boolean(busy)} onClick={load} className="flex h-10 items-center justify-center gap-2 rounded-xl border border-[#355465] bg-[#132737] px-3 text-xs text-slate-200 transition hover:border-teal-300/35 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Refresh</button>
        </div>

        {error && <div role="alert" className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</div>}
        {message && <div role="status" className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{message}</div>}

        <section className="rounded-2xl border border-[#2a4856] bg-[#132737] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-base font-semibold text-white">1. Train and evaluate</h2><p className="mt-1 text-xs text-slate-400">75% training data · 25% unseen holdout · precision ≥ 90% and recall ≥ 85% to validate</p></div>
                <span className={`rounded-full border px-3 py-1 text-[10px] font-semibold ${pythonHealth.available ? statusClass("ACTIVE") : statusClass("PENDING")}`}>Python specialized: {pythonHealth.available ? "online" : "offline"}</span>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_.7fr_.7fr_auto] xl:items-end">
                <Field label="Engine"><DarkSelect aria-label="Training engine" value={engine} onChange={(event) => { setEngine(event.target.value); if (event.target.value === "NODE") setDatasetSource("SIMULATED"); }} className={inputClass}><option value="NODE">Node baseline</option><option value="PYTHON" disabled={!pythonHealth.available}>Python specialized</option></DarkSelect></Field>
                <Field label="Module"><DarkSelect aria-label="Detection module" value={module} onChange={(event) => setModule(event.target.value)} className={inputClass}>{modules.map((item) => <option key={item} value={item}>{item}</option>)}</DarkSelect></Field>
                <Field label="Dataset"><DarkSelect aria-label="Training dataset" value={datasetSource} onChange={(event) => setDatasetSource(event.target.value)} className={inputClass}><option value="SIMULATED">Generated simulation</option><option value="REVIEWED" disabled={engine !== "PYTHON"}>Reviewed observations</option></DarkSelect></Field>
                <Field label="Samples"><input aria-label="Training samples" type="number" min="100" max="5000" step="1" value={sampleCount} onChange={(event) => setSampleCount(event.target.value)} className={inputClass} /></Field>
                <Field label="Seed"><input aria-label="Reproducible seed" type="number" step="1" value={seed} onChange={(event) => setSeed(event.target.value)} className={inputClass} /></Field>
                {canManage && <button type="button" disabled={Boolean(busy) || loading} onClick={train} className="flex h-11 items-center justify-center gap-2 rounded-xl border border-teal-300/30 bg-teal-400/15 px-4 text-xs font-semibold text-teal-100 transition hover:bg-teal-400/25 disabled:opacity-50"><Play className="h-4 w-4" />{busy === "train" ? "Training..." : "Train + evaluate"}</button>}
            </div>
            {!pythonHealth.available && <p className="mt-3 text-xs text-slate-400">Node baseline is ready. Python models require the local ML service and matching service key.</p>}
            {datasetSource === "REVIEWED" && <p className="mt-3 text-xs text-slate-400">Training uses the newest reviewed observations for this module; the later 25% are held out. At least 100 labels, including 20 of each class, are required. Both periods need both classes. Runs containing simulated observations stay marked simulated.</p>}
        </section>

        <section className="rounded-2xl border border-[#2a4856] bg-[#102333] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold text-white">Review incoming observations</h2><p className="mt-1 text-xs text-slate-400">Labels come from analyst review, never from the detector's own prediction.</p></div><p className="text-xs text-slate-300">{observationCounts.NORMAL || 0} normal · {observationCounts.ANOMALOUS || 0} anomalous · {observationCounts.UNREVIEWED || 0} unreviewed</p></div>
            {!observations.length ? <p className="mt-4 rounded-xl border border-dashed border-[#355465] p-5 text-center text-xs text-slate-400">No {module} observations yet. New telemetry and security events will appear here.</p> : <div className="marine-scrollbar mt-4 max-h-80 space-y-2 overflow-y-auto">{observations.map((item) => <div key={item._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2a4856] bg-[#091827] p-3"><div className="min-w-0"><p className="text-xs font-semibold text-slate-100">{item.vessel?.name || "Vessel"} · {item.sourceModel} · {item.simulated ? "Simulated" : "Operational"}</p><p className="mt-1 text-[10px] text-slate-400">{dateTime(item.createdAt)} · {String(item.sourceId).slice(-8)} · {Object.entries(item.features || {}).map(([name, value]) => `${name}: ${Number(value).toFixed(2)}`).join(" · ")}</p><p className="mt-1 text-[10px] text-teal-100/70">Evidence: {Object.entries(item.evidence || {}).map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(", ") : value ?? "unknown"}`).join(" · ") || "No summary available"}</p></div><div className="flex items-center gap-2"><Badge status={item.label || "UNREVIEWED"} />{canManage && <><button type="button" disabled={Boolean(busy)} onClick={() => perform(`label-${item._id}`, () => api.patch(`/intelligence/ml/observations/${item._id}/label`, { label: "NORMAL" }), "Observation reviewed.")} className="rounded-lg border border-emerald-400/25 px-2 py-1 text-[10px] text-emerald-200 disabled:opacity-40">Normal</button><button type="button" disabled={Boolean(busy)} onClick={() => perform(`label-${item._id}`, () => api.patch(`/intelligence/ml/observations/${item._id}/label`, { label: "ANOMALOUS" }), "Observation reviewed.")} className="rounded-lg border border-amber-400/25 px-2 py-1 text-[10px] text-amber-200 disabled:opacity-40">Anomalous</button></>}</div></div>)}</div>}
        </section>

        <div className="grid gap-4 xl:grid-cols-[1.1fr_.9fr]">
            <section className="overflow-hidden rounded-2xl border border-[#2a4856] bg-[#102333]">
                <div className="flex items-center gap-2 border-b border-[#2a4856] bg-[#152b3a] px-5 py-4"><Clock3 className="h-4 w-4 text-teal-300" /><h2 className="text-sm font-semibold text-white">2. Training runs</h2><span className="ml-auto text-xs text-slate-400">{runs.length} recent</span></div>
                {!runs.length ? <p className="p-8 text-center text-sm text-slate-400">No runs yet. Configure the training job above.</p> : <div className="max-h-[32rem] divide-y divide-[#2a4856] overflow-y-auto marine-scrollbar">{runs.map((item) => <article key={item._id} className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2"><div className="flex min-w-0 items-start gap-2.5">{item.status === "PASSED" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />}<div className="min-w-0"><p className="text-sm font-semibold text-slate-100">{item.module} <span className="font-normal text-slate-400">· {item.algorithm || "Node baseline"}</span></p><p className="mt-1 text-[11px] text-slate-400">{item.dataset?.sampleCount} {item.dataset?.simulated ? "simulated / mixed" : "reviewed operational"} samples · {item.dataset?.trainingCount} train / {item.dataset?.holdoutCount} holdout · seed {item.seed}</p></div></div><Badge status={item.status} /></div>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><Metric label="Precision" value={metric(item.metrics?.precision)} /><Metric label="Recall" value={metric(item.metrics?.recall)} /><Metric label="F1" value={metric(item.metrics?.f1)} /><Metric label="Accuracy" value={metric(item.metrics?.accuracy)} /></div>
                    <p className="mt-2 text-[10px] text-slate-500">{dateTime(item.createdAt)} · {item.durationMs} ms · Dataset SHA-256 {item.dataset?.hash?.slice(0, 12) || "--"}…</p>
                </article>)}</div>}
            </section>

            <section className="overflow-hidden rounded-2xl border border-[#2a4856] bg-[#102333]">
                <div className="flex items-center gap-2 border-b border-[#2a4856] bg-[#152b3a] px-5 py-4"><Cpu className="h-4 w-4 text-teal-300" /><h2 className="text-sm font-semibold text-white">3. Model registry</h2><span className="ml-auto text-xs text-slate-400">{models.length} artifacts</span></div>
                {!models.length ? <p className="p-8 text-center text-sm text-slate-400">Train a model to create its artifact and model card.</p> : <div className="max-h-[32rem] space-y-3 overflow-y-auto p-4 marine-scrollbar">{models.map((item) => <article key={item._id} className={`rounded-xl border p-4 ${selectedModelId === item._id ? "border-teal-300/40 bg-teal-400/[0.06]" : "border-[#2a4856] bg-[#0b1d2c]"}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2"><button type="button" onClick={() => { setSelectedModelId(item._id); setPrediction(null); setFeatures({}); }} className="min-w-0 text-left"><p className="break-words text-sm font-semibold text-slate-100">{item.modelKey} v{item.version}</p><p className="mt-1 text-[11px] text-slate-400">{item.artifact?.algorithm || "Model"} · {item.artifact?.featureNames?.length || 0} features</p></button><Badge status={item.status} /></div>
                    <p className="mt-3 text-xs text-slate-300">Precision {metric(item.validation?.precision)} · Recall {metric(item.validation?.recall)}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{item.modelCard?.purpose}. {item.modelCard?.limitations?.[0]}</p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-[10px] text-slate-500">Artifact {item.artifactHash?.slice(0, 16)}…</span>{item.status === "VALIDATED" && canManage && <button type="button" disabled={Boolean(busy) || (item.artifact?.engine === "PYTHON_SPECIALIZED" && !pythonHealth.available)} onClick={() => perform(`activate-${item._id}`, () => api.post(`/intelligence/learning/${item._id}/activate`), "Model activated.")} className="flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 disabled:opacity-40"><ShieldCheck className="h-3.5 w-3.5" />Activate fleet-wide</button>}</div>
                </article>)}</div>}
            </section>
        </div>

        {selectedModel && <div className="grid gap-4 xl:grid-cols-2">
            <section className="rounded-2xl border border-[#2a4856] bg-[#102333] p-5">
                <div className="flex items-center gap-2"><Activity className="h-4 w-4 text-teal-300" /><h2 className="text-sm font-semibold text-white">4. Inference preview</h2></div>
                <p className="mt-1 text-xs text-slate-400">Selected: {selectedModel.modelKey} v{selectedModel.version}. Enter normalized features from 0 to 1 and test the stored artifact.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{featureNames.map((name) => <Field key={name} label={name}><input type="number" aria-label={name} min="0" max="1" step="0.01" value={features[name] ?? "0"} onChange={(event) => setFeatures((current) => ({ ...current, [name]: event.target.value }))} className={inputClass} /></Field>)}</div>
                <div className="mt-4 flex flex-wrap items-center gap-3"><button type="button" disabled={Boolean(busy) || !featureNames.length || (selectedModel.artifact?.engine === "PYTHON_SPECIALIZED" && !pythonHealth.available)} onClick={preview} className="flex h-10 items-center gap-2 rounded-xl border border-teal-300/30 bg-teal-400/15 px-4 text-xs font-semibold text-teal-100 disabled:opacity-40"><Play className="h-3.5 w-3.5" />{busy === "infer" ? "Running..." : "Run preview"}</button>{prediction && <span className="text-sm font-semibold text-slate-100">{prediction.classification} · {metric(prediction.probability)} probability</span>}</div>
                {prediction && <p className="mt-2 text-xs text-slate-400">Threshold {metric(prediction.threshold)} · {prediction.algorithm || selectedModel.artifact?.algorithm}</p>}
            </section>
            <section className="rounded-2xl border border-[#2a4856] bg-[#102333] p-5">
                <div className="flex items-center gap-2"><Ship className="h-4 w-4 text-teal-300" /><h2 className="text-sm font-semibold text-white">5. Vessel deployments</h2></div>
                <p className="mt-1 text-xs text-slate-400">Activation applies the model to online vessels and queues offline vessels for synchronization.</p>
                {!modelDeployments.length ? (
                    <p className="mt-5 rounded-xl border border-dashed border-[#355465] p-6 text-center text-xs text-slate-400">No deployments for this model yet.</p>
                ) : (
                    <div className="marine-scrollbar mt-4 max-h-64 space-y-2 overflow-y-auto">
                        {modelDeployments.map((item) => <div key={item._id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2a4856] bg-[#0b1d2c] p-3">
                            <div><p className="text-xs font-semibold text-slate-100">{item.vessel?.name || "Vessel"}</p><p className="mt-1 text-[10px] text-slate-400">v{item.currentVersion || "--"} active · v{item.targetVersion || "--"} target · {item.vessel?.status || "UNKNOWN"}</p></div>
                            <div className="flex items-center gap-2">
                                <Badge status={item.status} />
                                {canManage && item.status === "PENDING" && item.vessel?.status !== "OFFLINE" && <button type="button" disabled={Boolean(busy)} onClick={() => perform(`sync-${item._id}`, () => api.post(`/intelligence/vessels/${item.vessel?._id || item.vessel}/sync`), "Vessel synchronized.")} className="rounded-lg border border-teal-300/25 px-2 py-1 text-[10px] text-teal-200 disabled:opacity-40">Sync</button>}
                                {canManage && item.previousVersion && ["APPLIED", "ROLLED_BACK"].includes(item.status) && <button type="button" disabled={Boolean(busy)} onClick={() => perform(`rollback-${item._id}`, () => api.post(`/intelligence/learning/deployments/${item._id}/rollback`), "Deployment rolled back.")} className="flex items-center gap-1 rounded-lg border border-amber-300/25 px-2 py-1 text-[10px] text-amber-200 disabled:opacity-40"><RotateCcw className="h-3 w-3" />Rollback</button>}
                            </div>
                        </div>)}
                    </div>
                )}
            </section>
        </div>}

        <div className="flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] p-4 text-xs leading-5 text-amber-100"><Beaker className="mt-0.5 h-4 w-4 shrink-0" /><p>Generated training is simulated. Reviewed training uses analyst-labelled observations and retains a simulated marker whenever any source event was simulated. Holdout metrics describe only the selected dataset; real maritime performance needs independent vessel trials. Deterministic checks remain active.</p></div>
    </div>;
};

const Field = ({ label, children }) => <div className="min-w-0"><span className="mb-1.5 block break-words text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>{children}</div>;
const Metric = ({ label, value }) => <div className="rounded-lg border border-[#2a4856] bg-[#091827] p-2.5"><p className="text-[10px] uppercase text-slate-400">{label}</p><p className="mt-1 text-sm font-semibold text-slate-100">{value}</p></div>;
const Badge = ({ status }) => <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${statusClass(status)}`}>{status}</span>;

export default MLLab;
