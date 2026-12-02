import { useEffect, useMemo, useState } from "react";
import {
    Activity,
    Anchor,
    BatteryCharging,
    Compass,
    Gauge,
    MapPin,
    Navigation,
    Radio,
    ShieldCheck,
    Ship,
    Thermometer,
    Waves,
    Wifi,
    Zap,
    CheckCircle2,
    XCircle,
    FlaskConical,
    LockKeyhole,
} from "lucide-react";
import { createSocket } from "../services/socket";
import api from "../services/api";
import { useAuth } from "../hooks/useAuth";


const DigitalTwin = () => {
    const { hasPermission } = useAuth();
    const canDecide = hasPermission("navigation-actions:manage");
    const [vessels, setVessels] = useState([]);
    const [telemetry, setTelemetry] = useState([]);
    const [actions, setActions] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [selectedId, setSelectedId] = useState("");
    const [loading, setLoading] = useState(true);
    const [actionBusy, setActionBusy] = useState(false);
    const [actionMessage, setActionMessage] = useState("");

    useEffect(() => {
        const loadData = async () => {
            try {
                const [vesselRes, telemetryRes, actionRes, sessionRes] = await Promise.all([
                    api.get("/vessels"),
                    api.get("/telemetry"),
                    api.get("/navigation-actions"),
                    api.get("/attack-simulation"),
                ]);
                const vesselData = vesselRes.data?.vessels || [];
                const telemetryData = telemetryRes.data?.data || [];
                setVessels(vesselData);
                setActions(actionRes.data?.actions || []);
                setSessions(sessionRes.data?.sessions || []);
                setTelemetry(telemetryData.map((item) => ({
                    vessel: item.vessel,
                    telemetry: item.telemetry || item,
                })));
                if (vesselData.length > 0) setSelectedId(vesselData[0]._id);
            } catch (error) {
                console.error("Digital Twin loading error:", error);
            } finally {
                setLoading(false);
            }
        };
        loadData();

        const socket = createSocket();

        socket.on("telemetry:update", (data) => {
            if (!data?.success || !Array.isArray(data.data)) return;

            const incoming = data.data.map((item) => ({
                vessel: item.vessel,
                telemetry: item.telemetry || item,
            }));

            setTelemetry((current) => {
                const merged = new Map(current.map((item) => [String(item.vessel?._id || item.vessel), item]));
                incoming.forEach((item) => merged.set(String(item.vessel?._id || item.vessel), item));
                return [...merged.values()];
            });
        });

        socket.on("navigation-action:update", (action) => {
            setActions((current) => [action, ...current.filter((item) => item._id !== action._id)]);
        });

        socket.on("simulation:update", (session) => {
            const vesselId = String(session?.vessel?._id || session?.vessel);
            setSessions((current) => [session, ...current.filter((item) => String(item.vessel?._id || item.vessel) !== vesselId)]);
        });

        return () => {
            socket.disconnect();
        };
    }, []);

    const selectedVessel = useMemo(
        () =>
            vessels.find(
                (vessel) =>
                    vessel._id === selectedId
            ),
        [vessels, selectedId]
    );

    const selectedTelemetry = useMemo(() => {
        const record = telemetry.find(
            (item) =>
                String(item.vessel?._id || item.vessel) === String(selectedId)
        );

        return record?.telemetry || null;
    }, [telemetry, selectedId]);

    const selectedAction = useMemo(() => actions.find((action) =>
        String(action.vessel?._id || action.vessel) === String(selectedId)
    ) || null, [actions, selectedId]);

    const selectedSession = useMemo(() => sessions.find((session) =>
        String(session.vessel?._id || session.vessel) === String(selectedId)
    ) || null, [sessions, selectedId]);

    const runAction = async (operation) => {
        if (!selectedAction) return;
        setActionBusy(true);
        setActionMessage("");
        try {
            const response = await api.post(`/navigation-actions/${selectedAction._id}/${operation}`, {});
            const updated = response.data?.action;
            if (updated) setActions((current) => [updated, ...current.filter((item) => item._id !== updated._id)]);
            if (response.data?.session) {
                const nextSession = response.data.session;
                setSessions((current) => [nextSession, ...current.filter((item) => String(item.vessel?._id || item.vessel) !== String(selectedId))]);
            }
            setActionMessage(response.data?.message || "Action updated");
        } catch (error) {
            setActionMessage(error.response?.data?.message || "Action failed");
        } finally {
            setActionBusy(false);
        }
    }

    const exitSafeMode = async () => {
        setActionBusy(true);
        setActionMessage("");
        try {
            const response = await api.post("/navigation-actions/safe-mode/exit", { vessel: selectedId });
            const nextSession = response.data?.session;
            if (nextSession) setSessions((current) => [nextSession, ...current.filter((item) => String(item.vessel?._id || item.vessel) !== String(selectedId))]);
            setActionMessage(response.data?.message || "Safe Mode exited");
        } catch (error) {
            setActionMessage(error.response?.data?.message || "Failed to exit Safe Mode");
        } finally {
            setActionBusy(false);
        }
    };

    const trustCurrentPosition = async () => {
        setActionBusy(true);
        setActionMessage("");
        try {
            const response = await api.post("/navigation-actions/trusted-position", {
                vessel: selectedId,
                latitude: selectedTelemetry?.navigationReference?.aisLatitude ?? selectedTelemetry?.latitude,
                longitude: selectedTelemetry?.navigationReference?.aisLongitude ?? selectedTelemetry?.longitude,
                speed: selectedTelemetry?.navigationReference?.simulatedSpeed ?? selectedTelemetry?.speed,
                heading: selectedTelemetry?.navigationReference?.gyroHeading ?? selectedTelemetry?.heading,
                reason: "Bridge officer verified the independent AIS/physical position",
            });
            setActionMessage(response.data?.message || "Trusted position saved");
        } catch (error) {
            setActionMessage(error.response?.data?.message || "Failed to save trusted position");
        } finally {
            setActionBusy(false);
        }
    };

    const getValue = (
        telemetryKey,
        vesselKey,
        fallback = "--"
    ) => {
        return (
            selectedTelemetry?.[telemetryKey] ??
            selectedVessel?.[vesselKey] ??
            fallback
        );
    };

    const formatNumber = (value, digits = 1) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))
        ? Number(value).toFixed(digits)
        : "--";

    if (loading) {
        return (
            <div className="flex min-h-[500px] items-center justify-center">
                <div className="flex items-center gap-3 text-sm text-slate-500">
                    <Activity className="h-4 w-4 animate-pulse text-cyan-400" />
                    Loading digital twin...
                </div>
            </div>
        );
    }

    return (
        <div className="digital-twin-page space-y-5">
            {/* HEADER */}

            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/10">
                        <Activity className="h-5 w-5 text-cyan-400" />
                    </div>

                    <div>
                        <h1 className="text-2xl font-bold text-white">
                            Digital Twin
                        </h1>

                        <p className="mt-1 text-sm text-slate-400">
                            Live virtual representation of
                            maritime vessel systems
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-3 py-2">
                    <span className="relative flex h-2.5 w-2.5">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    </span>

                    <span className="text-xs font-medium text-emerald-400">
                        DIGITAL TWIN ONLINE
                    </span>
                </div>
            </div>

            {/* VESSEL SELECTOR */}

            <div className="rounded-xl border border-[#2a4856] bg-[#132737] p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-600">
                            Select Vessel
                        </p>

                        <p className="mt-1 text-sm text-slate-400">
                            Select a vessel to inspect its live model and safety decisions
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {vessels.map((vessel) => (
                            <button
                                key={vessel._id}
                                onClick={() =>
                                    setSelectedId(vessel._id)
                                }
                                className={`rounded-lg border px-3 py-2 text-xs transition ${selectedId === vessel._id
                                        ? "border-teal-300/40 bg-teal-400/15 text-teal-100"
                                        : "border-[#355465] bg-[#0b1d2c] text-slate-400 hover:border-teal-300/35 hover:text-slate-200"
                                    }`}
                            >
                                {vessel.name}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="rounded-xl border border-[#2a4856] bg-[#102333] p-4 sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <FlaskConical className="h-5 w-5 text-cyan-400" />
                            <h2 className="font-semibold text-white">Navigation Response Safety Gate</h2>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                            Corrective navigation actions must pass the Digital Twin and receive human approval.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-3 py-1 text-[10px] font-semibold ${selectedSession?.safeMode?.active ? "border-amber-400/25 bg-amber-500/10 text-amber-300" : "border-[#355465] bg-[#0b1d2c] text-slate-400"}`}>
                            SAFE MODE {selectedSession?.safeMode?.active ? "ACTIVE" : "OFF"}
                        </span>
                        <span className="rounded-full border border-[#355465] bg-[#0b1d2c] px-3 py-1 text-[10px] font-semibold text-slate-300">
                            SOURCE: {selectedSession?.navigationSource || "GPS"}
                        </span>
                        <button
                            disabled={!canDecide || actionBusy || !selectedTelemetry}
                            onClick={trustCurrentPosition}
                            className="rounded-full border border-teal-300/30 bg-teal-400/10 px-3 py-1 text-[10px] font-semibold text-teal-200 transition hover:bg-teal-400/20 disabled:opacity-40"
                        >
                            Trust AIS / Physical Position
                        </button>
                    </div>
                </div>

                {actionMessage && <p className="mt-4 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300">{actionMessage}</p>}

                {!selectedAction ? (
                    <div className="mt-5 rounded-lg border border-slate-800 bg-slate-900/50 p-4 text-sm text-slate-500">
                        No corrective action is pending. GhostTrace will create one automatically after a confirmed navigation anomaly.
                    </div>
                ) : (
                    <div className="mt-4 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <TwinMetric label="Action" value={selectedAction.type?.replaceAll("_", " ")} />
                            <TwinMetric label="Workflow status" value={selectedAction.status} />
                            <TwinMetric label="Twin result" value={selectedAction.digitalTwin?.result || "NOT RUN"} />
                            <TwinMetric label="Correction distance" value={`${selectedAction.digitalTwin?.checks?.correctionDistanceMeters ?? "--"} m`} />
                        </div>

                        <div className={`rounded-lg border p-3.5 ${selectedAction.digitalTwin?.result === "SAFE" ? "border-emerald-500/25 bg-emerald-500/5" : selectedAction.digitalTwin?.result === "UNSAFE" ? "border-red-500/25 bg-red-500/5" : "border-[#2a4856] bg-[#0b1d2c]"}`}>
                            <div className="flex items-start gap-3">
                                {selectedAction.digitalTwin?.result === "SAFE"
                                    ? <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-400" />
                                    : <LockKeyhole className="mt-0.5 h-5 w-5 text-amber-400" />}
                                <div>
                                    <p className="text-sm font-semibold text-white">{selectedAction.reason}</p>
                                    <p className="mt-1 text-xs leading-5 text-slate-400">{selectedAction.digitalTwin?.summary || "Run the Digital Twin before making a decision."}</p>
                                </div>
                            </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <TwinMetric label="Last trusted position" value={`${formatNumber(selectedAction.trustedPosition?.latitude, 5)}, ${formatNumber(selectedAction.trustedPosition?.longitude, 5)}`} />
                            <TwinMetric label="Suspicious GPS position" value={`${formatNumber(selectedAction.suspiciousPosition?.latitude, 5)}, ${formatNumber(selectedAction.suspiciousPosition?.longitude, 5)}`} />
                        </div>

                        <div className="flex flex-wrap gap-2">
                            {(["PROPOSED", "FAILED"].includes(selectedAction.status)) && (
                                <button disabled={!canDecide || actionBusy} onClick={() => runAction("simulate")} className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-300 disabled:opacity-40">
                                    Run Digital Twin
                                </button>
                            )}
                            {selectedAction.status === "AWAITING_APPROVAL" && (
                                <button disabled={!canDecide || actionBusy || selectedAction.digitalTwin?.result !== "SAFE"} onClick={() => runAction("approve")} className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 disabled:opacity-40">
                                    <CheckCircle2 className="h-4 w-4" /> Approve & Apply Safe Mode
                                </button>
                            )}
                            {["PROPOSED", "AWAITING_APPROVAL"].includes(selectedAction.status) && (
                                <button disabled={!canDecide || actionBusy} onClick={() => runAction("reject")} className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 disabled:opacity-40">
                                    <XCircle className="h-4 w-4" /> Reject
                                </button>
                            )}
                            {selectedSession?.safeMode?.active && (
                                <button disabled={!canDecide || actionBusy} onClick={exitSafeMode} className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-300 disabled:opacity-40">
                                    Exit Safe Mode
                                </button>
                            )}
                        </div>
                        {!canDecide && <p className="text-xs text-amber-300">Your role has read-only access. An authorized bridge/ROC operator must decide.</p>}
                    </div>
                )}
            </div>

            {!selectedVessel ? (
                <EmptyState />
            ) : (
                <>
                    {/* VESSEL OVERVIEW */}

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.25fr_0.75fr]">
                        <div className="relative overflow-hidden rounded-2xl border border-[#2a4856] bg-[#102333]">
                            {/* Decorative grid */}

                            <div
                                className="pointer-events-none absolute inset-0 opacity-20"
                                style={{
                                    backgroundImage:
                                        "linear-gradient(rgba(34,211,238,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,.12) 1px, transparent 1px)",
                                    backgroundSize:
                                        "42px 42px",
                                }}
                            />

                            <div className="relative p-6">
                                <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                                    <div className="flex items-center gap-4">
                                        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10">
                                            <Ship className="h-8 w-8 text-cyan-400" />
                                        </div>

                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h2 className="text-xl font-bold text-white">
                                                    {selectedVessel.name}
                                                </h2>

                                                <StatusBadge
                                                    status={
                                                        selectedVessel.status
                                                    }
                                                />
                                            </div>

                                            <p className="mt-1 text-xs text-slate-500">
                                                {selectedVessel.vesselId}
                                                {" • "}
                                                {selectedVessel.vesselType ||
                                                    "MARITIME VESSEL"}
                                            </p>

                                            <p className="mt-2 text-xs text-slate-600">
                                                {
                                                    selectedVessel.route
                                                        ?.origin
                                                }{" "}
                                                →{" "}
                                                {
                                                    selectedVessel.route
                                                        ?.destination
                                                }
                                            </p>
                                        </div>
                                    </div>

                                    <div className="text-left md:text-right">
                                        <p className="text-[10px] uppercase tracking-wider text-slate-600">
                                            Current Risk
                                        </p>

                                        <p
                                            className={`mt-1 text-4xl font-black ${getRiskColor(
                                                selectedVessel.riskLevel
                                            )}`}
                                        >
                                            {selectedVessel.riskScore ??
                                                0}
                                        </p>

                                        <p
                                            className={`text-[10px] font-semibold ${getRiskColor(
                                                selectedVessel.riskLevel
                                            )}`}
                                        >
                                            {selectedVessel.riskLevel ||
                                                "UNKNOWN"}
                                        </p>
                                    </div>
                                </div>

                                <VesselTwinIllustration vesselType={selectedVessel.vesselType} />

                                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                                    <MiniMetric
                                        icon={Gauge}
                                        label="Speed"
                                        value={`${getValue(
                                            "speed",
                                            "speed",
                                            0
                                        )} kn`}
                                    />

                                    <MiniMetric
                                        icon={Compass}
                                        label="Heading"
                                        value={`${getValue(
                                            "heading",
                                            "heading",
                                            0
                                        )}°`}
                                    />

                                    <MiniMetric
                                        icon={Navigation}
                                        label="Destination"
                                        value={
                                            selectedVessel
                                                .destination ||
                                            selectedVessel.route
                                                ?.destination ||
                                            "--"
                                        }
                                    />

                                    <MiniMetric
                                        icon={MapPin}
                                        label="Position"
                                        value={`${Number(
                                            getValue(
                                                "latitude",
                                                "latitude",
                                                0
                                            )
                                        ).toFixed(3)}, ${Number(
                                            getValue(
                                                "longitude",
                                                "longitude",
                                                0
                                            )
                                        ).toFixed(3)}`}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* SYSTEM HEALTH */}

                        <div className="rounded-2xl border border-[#2a4856] bg-[#102333] p-5">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="font-semibold text-white">
                                        System Health
                                    </h3>

                                    <p className="mt-1 text-xs text-slate-600">
                                        Real-time digital state
                                    </p>
                                </div>

                                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                            </div>

                            <div className="mt-5 space-y-3">
                                <HealthRow
                                    icon={Radio}
                                    label="GPS Signal"
                                    value={`${getValue(
                                        "gpsSignal",
                                        null,
                                        0
                                    )}%`}
                                    progress={getValue(
                                        "gpsSignal",
                                        null,
                                        0
                                    )}
                                    status={
                                        Number(
                                            getValue(
                                                "gpsSignal",
                                                null,
                                                0
                                            )
                                        ) > 70
                                            ? "GOOD"
                                            : "WEAK"
                                    }
                                />

                                <HealthRow
                                    icon={Wifi}
                                    label="AIS System"
                                    value={getValue(
                                        "aisStatus",
                                        null,
                                        "UNKNOWN"
                                    )}
                                    progress={
                                        getValue(
                                            "aisStatus",
                                            null,
                                            "INACTIVE"
                                        ) === "ACTIVE"
                                            ? 100
                                            : 35
                                    }
                                    status={
                                        getValue(
                                            "aisStatus",
                                            null,
                                            "INACTIVE"
                                        )
                                    }
                                />

                                <HealthRow
                                    icon={Zap}
                                    label="Edge Device"
                                    value={getValue(
                                        "deviceStatus",
                                        null,
                                        "UNKNOWN"
                                    )}
                                    progress={
                                        getValue(
                                            "deviceStatus",
                                            null,
                                            "OFFLINE"
                                        ) === "ONLINE"
                                            ? 100
                                            : 45
                                    }
                                    status={getValue(
                                        "deviceStatus",
                                        null,
                                        "UNKNOWN"
                                    )}
                                />

                                <HealthRow
                                    icon={Thermometer}
                                    label="Engine Temperature"
                                    value={`${getValue(
                                        "engineTemperature",
                                        null,
                                        0
                                    )} °C`}
                                    progress={Math.min(
                                        Number(
                                            getValue(
                                                "engineTemperature",
                                                null,
                                                0
                                            )
                                        ),
                                        100
                                    )}
                                    status={
                                        Number(
                                            getValue(
                                                "engineTemperature",
                                                null,
                                                0
                                            )
                                        ) > 90
                                            ? "HIGH"
                                            : "NORMAL"
                                    }
                                />

                                <HealthRow
                                    icon={BatteryCharging}
                                    label="Fuel Level"
                                    value={`${getValue(
                                        "fuelLevel",
                                        null,
                                        0
                                    )}%`}
                                    progress={Number(
                                        getValue(
                                            "fuelLevel",
                                            null,
                                            0
                                        )
                                    )}
                                    status={
                                        Number(
                                            getValue(
                                                "fuelLevel",
                                                null,
                                                0
                                            )
                                        ) < 25
                                            ? "LOW"
                                            : "NORMAL"
                                    }
                                />
                            </div>
                        </div>
                    </div>

                    {/* TELEMETRY */}

                    <div>
                        <div className="mb-3 flex items-center justify-between">
                            <div>
                                <h2 className="font-semibold text-white">
                                    Live Telemetry
                                </h2>

                                <p className="mt-1 text-xs text-slate-600">
                                    Sensor and navigation state
                                </p>
                            </div>

                            <div className="flex items-center gap-2 text-[10px] text-emerald-400">
                                <Activity className="h-3.5 w-3.5" />
                                LIVE DATA
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                            <TelemetryCard
                                icon={Gauge}
                                label="Speed"
                                value={getValue(
                                    "speed",
                                    "speed",
                                    0
                                )}
                                unit="kn"
                            />

                            <TelemetryCard
                                icon={Compass}
                                label="Heading"
                                value={getValue(
                                    "heading",
                                    "heading",
                                    0
                                )}
                                unit="°"
                            />

                            <TelemetryCard
                                icon={Waves}
                                label="Depth"
                                value={getValue(
                                    "depth",
                                    null,
                                    0
                                )}
                                unit="m"
                            />

                            <TelemetryCard
                                icon={Radio}
                                label="GPS Signal"
                                value={getValue(
                                    "gpsSignal",
                                    null,
                                    0
                                )}
                                unit="%"
                            />

                            <TelemetryCard
                                icon={Thermometer}
                                label="Engine Temp"
                                value={getValue(
                                    "engineTemperature",
                                    null,
                                    0
                                )}
                                unit="°C"
                            />

                            <TelemetryCard
                                icon={BatteryCharging}
                                label="Fuel"
                                value={getValue(
                                    "fuelLevel",
                                    null,
                                    0
                                )}
                                unit="%"
                            />
                        </div>
                    </div>

                    {/* NAVIGATION + SECURITY */}

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        {/* Navigation */}

                        <div className="rounded-xl border border-[#2a4856] bg-[#102333] p-5">
                            <div className="flex items-center gap-2">
                                <Anchor className="h-4 w-4 text-cyan-400" />

                                <h3 className="font-semibold text-white">
                                    Navigation State
                                </h3>
                            </div>

                            <div className="mt-4 grid grid-cols-2 gap-3">
                                <InfoBox
                                    label="Latitude"
                                    value={Number(
                                        getValue(
                                            "latitude",
                                            "latitude",
                                            0
                                        )
                                    ).toFixed(5)}
                                />

                                <InfoBox
                                    label="Longitude"
                                    value={Number(
                                        getValue(
                                            "longitude",
                                            "longitude",
                                            0
                                        )
                                    ).toFixed(5)}
                                />

                                <InfoBox
                                    label="Origin"
                                    value={
                                        selectedVessel.route
                                            ?.origin || "--"
                                    }
                                />

                                <InfoBox
                                    label="Destination"
                                    value={
                                        selectedVessel.route
                                            ?.destination ||
                                        selectedVessel.destination ||
                                        "--"
                                    }
                                />
                            </div>
                        </div>

                        {/* Security */}

                        <div className="rounded-xl border border-[#2a4856] bg-[#102333] p-5">
                            <div className="flex items-center gap-2">
                                <ShieldCheck className="h-4 w-4 text-emerald-400" />

                                <h3 className="font-semibold text-white">
                                    Security State
                                </h3>
                            </div>

                            <div className="mt-4 grid grid-cols-2 gap-3">
                                <SecurityState
                                    label="Risk Level"
                                    value={
                                        selectedVessel.riskLevel ||
                                        "UNKNOWN"
                                    }
                                    danger={
                                        selectedVessel.riskLevel ===
                                        "CRITICAL" ||
                                        selectedVessel.riskLevel ===
                                        "HIGH"
                                    }
                                />

                                <SecurityState
                                    label="Risk Score"
                                    value={
                                        selectedVessel.riskScore ??
                                        0
                                    }
                                    danger={
                                        Number(
                                            selectedVessel.riskScore
                                        ) >= 67
                                    }
                                />

                                <SecurityState
                                    label="AIS State"
                                    value={getValue(
                                        "aisStatus",
                                        null,
                                        "UNKNOWN"
                                    )}
                                    danger={
                                        getValue(
                                            "aisStatus",
                                            null,
                                            "ACTIVE"
                                        ) !== "ACTIVE"
                                    }
                                />

                                <SecurityState
                                    label="Device"
                                    value={getValue(
                                        "deviceStatus",
                                        null,
                                        "UNKNOWN"
                                    )}
                                    danger={
                                        getValue(
                                            "deviceStatus",
                                            null,
                                            "ONLINE"
                                        ) !== "ONLINE"
                                    }
                                />
                            </div>
                        </div>
                    </div>

                    {/* DIGITAL TWIN FOOTER */}

                    <div className="flex flex-col gap-3 rounded-xl border border-[#2a4856] bg-[#132737] p-4 md:flex-row md:items-center md:justify-between">
                        <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-400/10">
                                <Activity className="h-4 w-4 text-cyan-400" />
                            </div>

                            <div>
                                <p className="text-xs font-semibold text-slate-300">
                                    Digital Twin Synchronization
                                </p>

                                <p className="mt-1 text-[10px] text-slate-600">
                                    Virtual state is synchronized
                                    with vessel telemetry
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 text-[10px] text-emerald-400">
                            <CheckDot />
                            SYNCHRONIZED
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

const VesselTwinIllustration = ({ vesselType }) => {
    const isTanker = vesselType === "TANKER";
    return (
        <div className="relative mt-5 overflow-hidden rounded-xl border border-[#2a4856] bg-[#081a28] px-3 pb-3 pt-2 sm:px-5" style={{ backgroundImage: "radial-gradient(ellipse at 50% 85%, rgba(20,184,166,0.14), transparent 65%)" }}>
            <svg viewBox="0 0 640 240" role="img" aria-label={`${vesselType?.replaceAll("_", " ") || "Vessel"} digital twin illustration`} className="mx-auto block h-auto max-h-[230px] w-full max-w-[640px]">
                <defs>
                    <linearGradient id="twinHull" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#28506a" />
                        <stop offset="100%" stopColor="#0d2638" />
                    </linearGradient>
                    <linearGradient id="twinDeck" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#c6d8dd" />
                        <stop offset="100%" stopColor="#6f98a7" />
                    </linearGradient>
                </defs>
                <path d="M18 203 C130 185 213 218 324 200 S529 184 623 204" fill="none" stroke="#2dd4bf" strokeOpacity="0.2" strokeWidth="2" />
                <path d="M38 218 C148 199 224 229 337 214 S520 204 603 219" fill="none" stroke="#59b9c3" strokeOpacity="0.13" strokeWidth="2" />
                <ellipse cx="320" cy="195" rx="277" ry="19" fill="#14b8a6" fillOpacity="0.08" />
                <path d="M49 133 L555 133 L599 153 L564 187 Q548 195 514 197 L90 197 Q68 194 59 178 Z" fill="url(#twinHull)" stroke="#6bb3bc" strokeWidth="2" />
                <path d="M58 137 L555 137 L591 153 L75 153 Z" fill="#3d7285" stroke="#8ecbd0" strokeWidth="1.5" />
                <path d="M80 177 Q285 185 553 177" fill="none" stroke="#44b7bd" strokeOpacity="0.5" strokeWidth="2" />
                <path d="M67 145 L551 145" fill="none" stroke="#d8eef0" strokeOpacity="0.38" strokeWidth="1" />
                <rect x="89" y="122" width="130" height="15" rx="3" fill="url(#twinDeck)" stroke="#9ec5c9" />
                <path d="M102 120 L102 94 Q102 90 107 90 L207 90 L215 120 Z" fill="#bfd3d8" stroke="#e3f3f1" strokeWidth="1.5" />
                <path d="M119 89 L127 70 L184 70 L194 89 Z" fill="#d1e1e2" stroke="#e8f4f1" strokeWidth="1.5" />
                <rect x="135" y="58" width="50" height="12" rx="2" fill="#8cb5be" />
                <path d="M163 58 L163 27 M154 41 L172 41 M161 29 L183 37" stroke="#a8d6d6" strokeWidth="2" strokeLinecap="round" />
                <circle cx="163" cy="26" r="3" fill="#2dd4bf" />
                {[112, 136, 160, 184].map((x) => <rect key={x} x={x} y="99" width="16" height="9" rx="2" fill="#2e6277" stroke="#82bac4" strokeWidth="1" />)}
                {[115, 145, 175].map((x) => <rect key={x} x={x} y="76" width="13" height="7" rx="1" fill="#2e6277" />)}
                <path d="M218 128 L533 128" stroke="#d5e7e6" strokeWidth="2" />
                {isTanker ? (
                    <g>
                        {[255, 326, 397, 468].map((x) => <g key={x}><rect x={x} y="108" width="61" height="23" rx="7" fill="#6d9eab" stroke="#d1e6e5" strokeWidth="1.5" /><path d={`M${x + 8} 117 H${x + 53}`} stroke="#d7eded" strokeOpacity="0.55" /><circle cx={x + 30} cy="106" r="3" fill="#9ac4c9" /></g>)}
                        <path d="M240 104 H528" stroke="#82bfc0" strokeWidth="2" />
                    </g>
                ) : (
                    <g>
                        {[240, 305, 370, 435, 500].map((x, index) => <g key={x}><rect x={x} y="101" width="58" height="29" rx="2" fill={index % 2 ? "#47788a" : "#608f9c"} stroke="#b6d3d5" strokeWidth="1" /><path d={`M${x + 10} 103 V128 M${x + 20} 103 V128 M${x + 30} 103 V128 M${x + 40} 103 V128 M${x + 50} 103 V128`} stroke="#234b5f" strokeOpacity="0.6" /></g>)}
                        {[272, 337, 402, 467].map((x) => <rect key={x} x={x} y="82" width="58" height="18" rx="2" fill="#2c5a70" stroke="#8cb9c0" strokeWidth="1" />)}
                    </g>
                )}
                <path d="M37 169 L49 177 M25 180 L46 186 M594 182 L615 174" stroke="#67d6d1" strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <div className="flex items-center justify-between border-t border-[#2a4856] pt-2 text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">
                <span>Virtual vessel model</span>
                <span className="text-teal-300">{vesselType?.replaceAll("_", " ") || "Vessel"}</span>
            </div>
        </div>
    );
};

// ========================================
// MINI METRIC
// ========================================

const MiniMetric = ({
    icon: Icon,
    label,
    value,
}) => {
    const displayValue = label === "Speed" ? `${Number.parseFloat(value).toFixed(1)} kn`
        : label === "Heading" ? `${Math.round(Number.parseFloat(value))}°` : value;
    return (
        <div className="rounded-lg border border-[#2a4856] bg-[#0b1d2c] p-3">
            <div className="flex items-center gap-2">
                <Icon className="h-3.5 w-3.5 text-cyan-400" />

                <span className="text-[9px] uppercase tracking-wider text-slate-600">
                    {label}
                </span>
            </div>

            <p className="mt-2 truncate text-sm font-semibold text-slate-200" title={String(displayValue)}>
                {displayValue}
            </p>
        </div>
    );
};

// ========================================
// TELEMETRY CARD
// ========================================

const TelemetryCard = ({
    icon: Icon,
    label,
    value,
    unit,
}) => {
    const displayValue = Number.isFinite(Number(value)) ? Number(value).toFixed(label === "Heading" ? 0 : 1) : value;
    return (
        <div className="rounded-xl border border-[#2a4856] bg-[#132737] p-4">
            <div className="flex items-center justify-between">
                <Icon className="h-4 w-4 text-cyan-400" />

                <span className="text-[9px] uppercase tracking-wider text-slate-600">
                    LIVE
                </span>
            </div>

            <p className="mt-4 text-[10px] text-slate-600">
                {label}
            </p>

            <div className="mt-1 flex items-baseline gap-1">
                <span className="text-xl font-bold text-white">
                    {displayValue}
                </span>

                <span className="text-[10px] text-slate-600">
                    {unit}
                </span>
            </div>
        </div>
    );
};

const TwinMetric = ({ label, value }) => (
    <div className="min-w-0 rounded-lg border border-[#2a4856] bg-[#0b1d2c] p-3">
        <p className="text-[10px] uppercase tracking-wider text-slate-400">{label}</p>
        <p className="mt-1.5 break-words text-xs font-semibold text-slate-100">{value || "--"}</p>
    </div>
);

// ========================================
// HEALTH ROW
// ========================================

const HealthRow = ({
    icon: Icon,
    label,
    value,
    progress,
    status,
}) => {
    const numericValue = Number.parseFloat(value);
    const displayValue = Number.isFinite(numericValue) && ["GPS Signal", "Fuel Level", "Engine Temperature"].includes(label)
        ? `${numericValue.toFixed(1)}${label === "Engine Temperature" ? " °C" : "%"}`
        : value;
    return (
        <div className="rounded-lg border border-[#2a4856] bg-[#0b1d2c] p-3">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 text-slate-500" />

                    <span className="text-xs text-slate-400">
                        {label}
                    </span>
                </div>

                <span
                    className={`text-[9px] font-semibold ${status === "GOOD" ||
                            status === "ACTIVE" ||
                            status === "ONLINE" ||
                            status === "NORMAL"
                            ? "text-emerald-400"
                            : "text-amber-400"
                        }`}
                >
                    {status}
                </span>
            </div>

            <div className="mt-2 flex items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                    <div
                        className="h-full rounded-full bg-cyan-400 transition-all"
                        style={{
                            width: `${Math.max(
                                0,
                                Math.min(Number(progress) || 0, 100)
                            )}%`,
                        }}
                    />
                </div>

                <span className="w-16 shrink-0 text-right text-[10px] font-medium text-slate-300">
                    {displayValue}
                </span>
            </div>
        </div>
    );
};

// ========================================
// INFO BOX
// ========================================

const InfoBox = ({
    label,
    value,
}) => {
    return (
        <div className="rounded-lg border border-[#2a4856] bg-[#0b1d2c] p-3">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">
                {label}
            </p>

            <p className="mt-1 truncate text-xs font-medium text-slate-300">
                {value}
            </p>
        </div>
    );
};

// ========================================
// SECURITY STATE
// ========================================

const SecurityState = ({
    label,
    value,
    danger,
}) => {
    return (
        <div className="flex items-center justify-between rounded-lg border border-[#2a4856] bg-[#0b1d2c] p-3">
            <span className="text-xs text-slate-500">
                {label}
            </span>

            <span
                className={`text-xs font-semibold ${danger
                        ? "text-red-400"
                        : "text-emerald-400"
                    }`}
            >
                {value}
            </span>
        </div>
    );
};

// ========================================
// STATUS
// ========================================

const StatusBadge = ({ status }) => {
    const styles = {
        ONLINE:
            "border-emerald-400/20 bg-emerald-400/10 text-emerald-400",
        OFFLINE:
            "border-slate-700 bg-slate-800 text-slate-500",
        WARNING:
            "border-amber-400/20 bg-amber-400/10 text-amber-400",
        CRITICAL:
            "border-red-400/20 bg-red-400/10 text-red-400",
    };

    return (
        <span
            className={`rounded-full border px-2 py-1 text-[9px] font-semibold ${styles[status] ||
                "border-slate-700 bg-slate-800 text-slate-500"
                }`}
        >
            {status || "UNKNOWN"}
        </span>
    );
};

// ========================================
// EMPTY
// ========================================

const EmptyState = () => {
    return (
        <div className="flex min-h-[400px] flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-950/70">
            <Ship className="h-10 w-10 text-slate-700" />

            <p className="mt-4 text-sm text-slate-500">
                No vessel available
            </p>
        </div>
    );
};

// ========================================
// HELPERS
// ========================================

const getRiskColor = (level) => {
    switch (level) {
        case "CRITICAL":
            return "text-red-400";

        case "HIGH":
            return "text-orange-400";

        case "MEDIUM":
            return "text-amber-400";

        case "LOW":
            return "text-emerald-400";

        default:
            return "text-slate-400";
    }
};

const CheckDot = () => (
    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400/10">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
    </span>
);

export default DigitalTwin;
