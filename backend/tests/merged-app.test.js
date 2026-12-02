const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
process.env.NODE_ENV = "production";
process.env.JWT_SECRET = "local-integration-test-secret-at-least-32-characters";
const app = require("../src/app");
const User = require("../src/models/User");
const { ACCESS_TOKEN_COOKIE, TOKEN_ISSUER, TOKEN_AUDIENCE } = require("../src/controllers/auth.controller");
const { verifySessionToken } = require("../src/middleware/auth.middleware");
const { getPermissionsForRole, PERMISSIONS } = require("../src/utils/accessControl");
const { sanitize } = require("../src/middleware/audit.middleware");
const { vesselScope, canAccessVessel } = require("../src/utils/dataScope");
const { normalizeTelemetrySample } = require("../src/services/telemetry.service");
const { isValidIngestionKey } = require("../src/middleware/telemetryIngestion.middleware");
const { analyzeGhostTrace } = require("../src/services/ghostTrace.service");
const { evaluateDigitalTwin } = require("../src/services/navigationResponse.service");
const { createTextPdf } = require("../src/services/pdf.service");
const { inferredTimeline } = require("../src/services/incidentReport.service");
const { evaluateDeviceHealth, applyMlDeviceRisk } = require("../src/services/edgeArmor.service");
const { scoreUnknownDomain, evaluateSegmentation } = require("../src/services/netGuard.service");
const { analyzeAttackSequence, applyMlAttackRisk } = require("../src/services/agentWatch.service");
const { calculateSupplierRisk, buildWhatIfScenario } = require("../src/services/fleetChoke.service");
const { scoreDistressSignal } = require("../src/services/sarVerify.service");
const { scoreRemoteCommand, applyMlCommandRisk } = require("../src/services/rocShield.service");
const { generateSecret, generateTotp, verifyTotp } = require("../src/services/totp.service");
const { analyzeFileActivity, encryptPayload, decryptPayload } = require("../src/services/recoveryShield.service");
const { fingerprintFor } = require("../src/services/threatIntelligence.service");
const { hashContent } = require("../src/services/compliance.service");
const { generateDataset, trainLogisticRegression, evaluateArtifact, predictProbability, runtimeFeatures } = require("../src/services/mlTraining.service");
const { normalizeFeatures } = require("../src/services/mlObservation.service");
const { findDangerousKey } = require("../src/middleware/platform.middleware");
const { observeOperation, snapshot: observabilitySnapshot, prometheus } = require("../src/services/observability.service");
const { MODES, SEVERITY_PRIORITY, RETENTION_MS, syncBatchLimitForMode } = require("../src/services/connectivity.service");
const { ensureExplanation, presentAlertForRole } = require("../src/services/explanation.service");
const { metric: navigationMetric, effectiveThreshold, analyzeSlowDrift } = require("../src/services/ghostTraceBaseline.service");
let server, base;
before(async () => {
  server = await new Promise(resolve => { const instance = app.listen(0, "127.0.0.1", () => resolve(instance)); });
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => new Promise(resolve => server.close(resolve)));
const post = (url, body, headers={}) => fetch(base + url, {method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
const cookieFrom = response => response.headers.get("set-cookie").split(";")[0];

test("production entries stay isolated and security headers are present", async () => {
  const website = await fetch(base + "/login");
  const websiteHtml = await website.text();
  assert.match(websiteHtml,/bootstrap.min.css/);
  assert.equal(website.headers.get("x-frame-options"),"DENY");
  assert.equal(website.headers.get("x-content-type-options"),"nosniff");
  const dashboard = await fetch(base + "/dashboard/navigation");
  const dashboardHtml = await dashboard.text();
  assert.match(dashboardHtml,/assets\/dashboard-.*\.css/);
  assert.doesNotMatch(dashboardHtml,/bootstrap.min.css/);
  assert.equal((await fetch(base + "/api/does-not-exist")).status,404);
});

test("missing, malformed and legacy JWT sessions are rejected", async () => {
  assert.equal((await fetch(base + "/api/auth/me")).status,401);
  assert.equal((await fetch(base + "/api/dashboard/stats",{headers:{Authorization:"Bearer invalid"}})).status,401);
  const legacy = jwt.sign({userId:"507f1f77bcf86cd799439011",role:"ADMIN"},process.env.JWT_SECRET);
  assert.equal((await fetch(base + "/api/dashboard/stats",{headers:{Authorization:`Bearer ${legacy}`}})).status,401);
});

test("website forms keep server-side validation", async () => {
  for (const endpoint of ["contact","newsletter","service-request"]) assert.equal((await post("/api/forms/"+endpoint,{})).status,400);
});

test("both stored password formats create an HttpOnly cookie session", async t => {
  const password="correct password";
  const hash=await bcrypt.hash(password,4);
  for(const field of ["password","passwordHash"]){
    const user={_id:"507f1f77bcf86cd799439011",name:"Test",email:`${field}@example.com`,role:"BRIDGE_OFFICER",active:true,[field]:hash,save:async()=>{}};
    const findMock=t.mock.method(User,"findOne",()=>({select:async()=>user}));
    const response=await post("/api/auth/login",{email:user.email,password});
    assert.equal(response.status,200);
    const data=await response.json();
    assert.equal(data.token,undefined);
    const setCookie=response.headers.get("set-cookie");
    assert.match(setCookie,/marineaegis_session=/);
    assert.match(setCookie,/HttpOnly/i);
    assert.match(setCookie,/SameSite=Strict/i);
    assert.match(setCookie,/Secure/i);
    const token=decodeURIComponent(cookieFrom(response).slice(ACCESS_TOKEN_COOKIE.length+1));
    assert.equal(verifySessionToken(token).userId,user._id);
    findMock.mock.restore();
  }
});

test("cookie authenticates current user and logout clears it", async t => {
  const user={_id:"507f1f77bcf86cd799439011",name:"Test",email:"me@example.com",role:"BRIDGE_OFFICER",active:true};
  const token=jwt.sign({role:user.role},process.env.JWT_SECRET,{subject:user._id,issuer:TOKEN_ISSUER,audience:TOKEN_AUDIENCE,algorithm:"HS256",expiresIn:"8h"});
  t.mock.method(User,"findById",()=>({select:async()=>user}));
  const me=await fetch(base+"/api/auth/me",{headers:{Cookie:`${ACCESS_TOKEN_COOKIE}=${token}`}});
  assert.equal(me.status,200);
  const meBody=await me.json();
  assert.equal(meBody.user.id,user._id);
  assert.equal(meBody.user.role,user.role);
  const logout=await post("/api/auth/logout",{});
  assert.match(logout.headers.get("set-cookie"),/marineaegis_session=;/);
});

test("registration validates input and never accepts a requested admin role", async t => {
  assert.equal((await post("/api/auth/register",{name:"Test",email:"test@example.com",password:"short",confirmPassword:"short"})).status,400);
  t.mock.method(User,"exists",async()=>false);
  let saved;
  t.mock.method(User,"create",async data=>{saved=data;return {_id:"507f1f77bcf86cd799439011",...data,save:async()=>{}};});
  const response=await post("/api/auth/register",{name:"Test",email:"TEST@example.com",password:"correct password",confirmPassword:"correct password",role:"ADMIN"});
  assert.equal(response.status,201);
  assert.equal(saved.role,"BRIDGE_OFFICER");
  assert.equal(saved.email,"test@example.com");
  assert.equal(await bcrypt.compare("correct password",saved.password),true);
});

test("login endpoint rate-limits repeated attempts", async t => {
  t.mock.method(User,"findOne",()=>({select:async()=>null}));
  let response;
  for(let i=0;i<11;i++) response=await post("/api/auth/login",{email:"limited@example.com",password:"wrong password"});
  assert.equal(response.status,429);
  assert.ok(Number(response.headers.get("retry-after"))>0);
});

test("legacy and PRD roles resolve to least-privilege permissions", () => {
  assert.ok(getPermissionsForRole("BRIDGE_OFFICER").includes(PERMISSIONS.NAVIGATION_VIEW));
  assert.equal(getPermissionsForRole("BRIDGE_OFFICER").includes(PERMISSIONS.USERS_MANAGE),false);
  assert.ok(getPermissionsForRole("COMPLIANCE_AUDITOR").includes(PERMISSIONS.AUDIT_LOGS_VIEW));
  assert.equal(getPermissionsForRole("COMPLIANCE_AUDITOR").includes(PERMISSIONS.DEVICE_QUARANTINE),false);
});

test("audit metadata redacts nested authentication secrets", () => {
  assert.deepEqual(
    sanitize({email:"test@example.com",password:"secret",nested:{mfaCode:"123456"}}),
    {email:"test@example.com",password:"[REDACTED]",nested:{mfaCode:"[REDACTED]"}}
  );
});

test("vessel data scope denies unassigned vessels", () => {
  const scopedRequest={user:{allVessels:false,vesselAccess:["507f1f77bcf86cd799439011"]}};
  assert.deepEqual(vesselScope(scopedRequest),{vessel:{$in:["507f1f77bcf86cd799439011"]}});
  assert.equal(canAccessVessel(scopedRequest,"507f1f77bcf86cd799439011"),true);
  assert.equal(canAccessVessel(scopedRequest,"507f191e810c19729de860ea"),false);
  assert.deepEqual(vesselScope({user:{allVessels:true}},"_id"),{});
});

test("telemetry ingestion validates ranges, source time and normalizes values", () => {
  const now=new Date("2026-01-01T00:00:00.000Z");
  const sample=normalizeTelemetrySample({
    vessel:"507f1f77bcf86cd799439011",latitude:"18.94",longitude:72.835,
    speed:"12.5",heading:360,source:"nmea",timestamp:"2025-12-31T23:59:00.000Z",
    deviceId:"ESP32-BRIDGE-01",
    mpu6050:{accel:{x:0.04,y:-0.02,z:1.01},gyro:{x:0.2,y:0.1,z:1.4},temperature:31.5,motionDetected:true},
    aisLatitude:18.9401,aisLongitude:72.8351,gyroHeading:359,simulatedSpeed:12.2
  },now);
  assert.equal(sample.speed,12.5);
  assert.equal(sample.source,"NMEA");
  assert.equal(sample.sensorNode.deviceId,"ESP32-BRIDGE-01");
  assert.equal(sample.motion.accelerometer.z,1.01);
  assert.equal(sample.motion.gyroscope.z,1.4);
  assert.equal(sample.navigationReference.gyroHeading,359);
  assert.throws(()=>normalizeTelemetrySample({vessel:"bad",latitude:0,longitude:0},now),/valid vessel id/);
  assert.throws(()=>normalizeTelemetrySample({vessel:"507f1f77bcf86cd799439011",latitude:91,longitude:0},now),/latitude/);
  assert.throws(()=>normalizeTelemetrySample({vessel:"507f1f77bcf86cd799439011",latitude:0,longitude:0,timestamp:"2026-01-01T00:06:00.000Z"},now),/5 minutes/);
  assert.throws(()=>normalizeTelemetrySample({vessel:"507f1f77bcf86cd799439011",latitude:0,longitude:0,mpu6050:{accel:{x:17}}},now),/accelerometer.x/);
});

test("telemetry agent key requires a configured 32-character secret", () => {
  const key="a-secure-telemetry-key-with-32-characters";
  assert.equal(isValidIngestionKey(key,key),true);
  assert.equal(isValidIngestionKey("wrong",key),false);
  assert.equal(isValidIngestionKey("short","short"),false);
});

test("GhostTrace raises confidence when GPS movement conflicts with MPU6050 and AIS", () => {
  const previous={latitude:18,longitude:72,speed:10,heading:90,sourceTimestamp:new Date("2026-01-01T00:00:00Z")};
  const result=analyzeGhostTrace({
    latitude:18.01,longitude:72.01,speed:10,heading:90,timestamp:new Date("2026-01-01T00:00:10Z"),
    motion:{accelerometer:{x:0,y:0,z:1},gyroscope:{x:0,y:0,z:0},motionDetected:false},
    navigationReference:{aisLatitude:18,aisLongitude:72,gyroHeading:90,simulatedSpeed:10}
  },previous,0.7);
  assert.equal(result.detected,true);
  assert.equal(result.confidenceLevel,"HIGH");
  assert.ok(result.anomalyScores.physicalMotionMismatch>0.8);
  assert.match(result.explanation.whatCausedIt,/MPU6050/);
});

test("GhostTrace does not alert when independent motion and navigation signals agree", () => {
  const previous={latitude:18,longitude:72,speed:10,heading:90,sourceTimestamp:new Date("2026-01-01T00:00:00Z")};
  const result=analyzeGhostTrace({
    latitude:18,longitude:72.00049,speed:10,heading:90,timestamp:new Date("2026-01-01T00:00:10Z"),
    motion:{accelerometer:{x:0.1,y:0,z:1},gyroscope:{x:0,y:0,z:3},motionDetected:true},
    navigationReference:{aisLatitude:18,aisLongitude:72.00049,gyroHeading:90,simulatedSpeed:10}
  },previous,0.7);
  assert.equal(result.detected,false);
  assert.ok(result.confidenceScore<0.2);
});

test("college demo 650 metre GPS injection triggers while AIS and MPU6050 stay on the real route", () => {
  const previous={latitude:18.94,longitude:72.835,speed:10,heading:280,sourceTimestamp:new Date("2026-01-01T00:00:00Z")};
  const actual={latitude:18.94001,longitude:72.83485};
  const spoofedLatitude=actual.latitude+(650/111320);
  const result=analyzeGhostTrace({
    latitude:spoofedLatitude,longitude:actual.longitude,speed:10,heading:280,timestamp:new Date("2026-01-01T00:00:03Z"),
    motion:{accelerometer:{x:0.05,y:0.02,z:1},gyroscope:{x:0,y:0,z:0.4},motionDetected:true},
    navigationReference:{aisLatitude:actual.latitude,aisLongitude:actual.longitude,gyroHeading:280,simulatedSpeed:10}
  },previous,0.7);
  assert.equal(result.detected,true);
  assert.notEqual(result.alertType,"SIGNALS_CONSISTENT");
  assert.ok(result.signalsEvaluated.aisGapMeters>600);
});

test("Digital Twin permits a recent bounded correction but blocks a stale trusted position", () => {
  const now=new Date("2026-01-01T00:10:00Z");
  const base={
    trustedPosition:{latitude:18.94,longitude:72.835,speed:10,heading:280,timestamp:new Date("2026-01-01T00:09:30Z")},
    suspiciousPosition:{latitude:18.94584,longitude:72.835,speed:10,heading:280,timestamp:now}
  };
  const safe=evaluateDigitalTwin(base,now);
  assert.equal(safe.result,"SAFE");
  assert.equal(safe.checks.requiresHumanApproval,true);
  const unsafe=evaluateDigitalTwin({...base,trustedPosition:{...base.trustedPosition,timestamp:new Date("2025-12-31T23:00:00Z")}},now);
  assert.equal(unsafe.result,"UNSAFE");
  assert.equal(unsafe.checks.trustedPositionFresh,false);
});

test("incident security report generator creates a real PDF document", () => {
  const pdf=createTextPdf("MarineAegis Report",["Incident GTI-1","GPS spoofing detected"]);
  assert.equal(pdf.subarray(0,8).toString("ascii"),"%PDF-1.4");
  assert.match(pdf.toString("ascii"),/xref/);
  assert.match(pdf.toString("ascii"),/%%EOF/);
});

test("legacy incident replay is reconstructed chronologically from stored evidence", () => {
  const timeline=inferredTimeline({
    incident:{description:"Investigation",source:"ESP32",severity:"CRITICAL",detectedAt:new Date("2026-01-01T00:00:03Z")},
    alert:{title:"Spoof alert",message:"Mismatch",source:"ESP32",severity:"CRITICAL",detectedAt:new Date("2026-01-01T00:00:02Z")},
    detection:{createdAt:new Date("2026-01-01T00:00:01Z"),confidenceScore:0.95,alertType:"GPS_POSITION_INCONSISTENT",explanation:{whatCausedIt:"AIS mismatch"}},
    action:{createdAt:new Date("2026-01-01T00:00:04Z"),actionId:"NAV-1",status:"AWAITING_APPROVAL",digitalTwin:{result:"SAFE",summary:"Safe",simulatedAt:new Date("2026-01-01T00:00:04Z")}},
  });
  assert.deepEqual(timeline.map(event=>event.eventType),["DETECTION","ALERT_CREATED","INCIDENT_CREATED","DIGITAL_TWIN_RESULT"]);
  assert.ok(timeline.every(event=>event.data.inferred));
});

test("EdgeArmor explains healthy, stale and firmware-tampered device scores", () => {
  const healthy=evaluateDeviceHealth({deviceStatus:"ONLINE",signalStrength:90,temperature:32,reportedFirmware:"1.0.0",approvedFirmware:"1.0.0"});
  assert.equal(healthy.riskScore,0);
  assert.equal(healthy.effectiveStatus,"ONLINE");
  const compromised=evaluateDeviceHealth({deviceStatus:"OFFLINE",signalStrength:8,temperature:80,reportedFirmware:"evil",approvedFirmware:"1.0.0",heartbeatAgeSeconds:180});
  assert.equal(compromised.riskScore,100);
  assert.equal(compromised.riskLevel,"CRITICAL");
  assert.ok(compromised.anomalyCodes.includes("FIRMWARE_MISMATCH"));
  assert.ok(compromised.anomalyCodes.includes("HEARTBEAT_MISSING"));
});

test("NetGuard explains suspicious domains and applies default-deny segmentation", () => {
  const suspicious=scoreUnknownDomain("malware-command-control.xyz");
  assert.equal(suspicious.suspicious,true);
  assert.ok(suspicious.score>=70);
  assert.ok(suspicious.signals.length>=2);
  const policy={segmentationRules:[
    {from:"MARINEAEGIS",to:"OT",action:"ALLOW",reason:"Monitoring"},
    {from:"CREW",to:"OT",action:"BLOCK",reason:"Crew isolation"},
  ]};
  assert.equal(evaluateSegmentation({sourceSegment:"MARINEAEGIS",destinationSegment:"OT",policy}).verdict,"ALLOWED");
  const blocked=evaluateSegmentation({sourceSegment:"CREW",destinationSegment:"OT",policy});
  assert.equal(blocked.verdict,"BLOCKED");
  assert.match(blocked.reason,/Crew isolation/);
});

test("AgentWatch distinguishes machine-speed progression from incomplete activity", () => {
  const base=Date.parse("2026-01-01T00:00:00Z");
  const kinds=[
    ["NETWORK_SCAN","RECON"],["NETWORK_SCAN","RECON"],["AUTH_FAILURE","CREDENTIAL_ATTACK"],
    ["AUTH_SUCCESS","CREDENTIAL_ATTACK"],["PRIVILEGE_ESCALATION","LATERAL_MOVEMENT"],
    ["COMMAND_EXECUTION","LATERAL_MOVEMENT"],["EXFILTRATION","EXFILTRATION"],
  ];
  const fast=analyzeAttackSequence(kinds.map(([eventKind,stage],index)=>({eventKind,stage,timestamp:new Date(base+index*500)})));
  assert.equal(fast.classification,"AUTONOMOUS_SUSPECTED");
  assert.equal(fast.confidenceLevel,"HIGH");
  assert.equal(fast.stages.length,4);
  assert.ok(fast.mitreTechniques.some(item=>item.techniqueId==="T1041"));
  const incomplete=analyzeAttackSequence(kinds.slice(0,4).map(([eventKind,stage],index)=>({eventKind,stage,timestamp:new Date(base+index*500)})));
  assert.equal(incomplete.classification,"INCOMPLETE");
  assert.ok(incomplete.confidence<70);
});

test("FleetChoke calculates weighted supplier exposure and vessel blast radius", () => {
  const supplier={name:"Test Navigation Vendor",baseRisk:10,cves:[{cvssScore:9.8}]};
  const assets=[
    {vessel:"vessel-a",criticality:"SAFETY_CRITICAL",operationalStatus:"ACTIVE"},
    {vessel:"vessel-a",criticality:"OPERATIONAL",operationalStatus:"ACTIVE"},
    {vessel:"vessel-b",criticality:"STANDARD",operationalStatus:"ACTIVE"},
  ];
  const risk=calculateSupplierRisk({supplier,assets,edgeDevices:[{health:{riskScore:80}}]});
  assert.equal(risk.blastRadius,7);
  assert.equal(risk.affectedVesselCount,2);
  assert.equal(risk.riskLevel,"HIGH");
  assert.ok(risk.riskScore>=55);
  const scenario=buildWhatIfScenario({supplier,assets,compromiseSeverity:90});
  assert.equal(scenario.affectedVessels.length,2);
  assert.equal(scenario.totalAssets,3);
  assert.equal(scenario.affectedVessels[0].vessel,"vessel-a");
  assert.ok(scenario.affectedVessels[0].projectedRisk>scenario.affectedVessels[1].projectedRisk);
});

test("SARVerify accepts corroborated distress and rejects a known hoax", () => {
  const genuine=scoreDistressSignal({
    input:{format:"AIS_EPIRB",mmsi:"419001234",distressNature:"SINKING",claimedLocation:{latitude:18.94,longitude:72.84},signal:{protocolValid:true,signalStrength:90,corroboratingSources:["COAST_GUARD","EPIRB_SATELLITE","NEARBY_VESSEL"]}},
    registry:{active:true,falseAlarmCount:0,confirmedHoaxCount:0,lastKnownLocation:{latitude:18.94,longitude:72.84}},
    nearbyVessels:[{latitude:18.95,longitude:72.84}],weather:{condition:"ROUGH",waveHeightMeters:4,observedAt:new Date()},
  });
  assert.equal(genuine.decision,"AUTO_ACCEPTED");
  assert.ok(genuine.trustScore>0.75);
  assert.equal(Object.keys(genuine.scores).length,5);
  const hoax=scoreDistressSignal({
    input:{format:"DSC",mmsi:"999666333",distressNature:"DISABLED",claimedLocation:{latitude:18.94,longitude:72.84},signal:{protocolValid:false,signalStrength:15,corroboratingSources:[]}},
    registry:{active:false,falseAlarmCount:4,confirmedHoaxCount:2,lastKnownLocation:{latitude:12,longitude:68}},
    nearbyVessels:[],weather:{condition:"CALM",waveHeightMeters:.2,observedAt:new Date()},falseAlarmZoneCount:1,
  });
  assert.equal(hoax.decision,"LIKELY_FALSE");
  assert.ok(hoax.trustScore<0.4);
  assert.match(hoax.explanation.whyItMatters,/course-diversion/);
});

test("ROCShield executes normal commands and blocks unauthenticated command channels", () => {
  const baseline={totalCommands:20,commandTypeCounts:{SET_SPEED:10,CHANGE_ROUTE:2},hourCounts:{"10":5}};
  const safe=scoreRemoteCommand({input:{type:"SET_SPEED",parameters:{speed:12},issuedAt:new Date("2026-01-01T10:00:00Z"),channelAuthenticated:true},operatorRole:"ROC_OPERATOR",baseline,vesselState:{heading:90,speed:10,status:"ONLINE"},recentCommands:[]});
  assert.equal(safe.decision,"AUTO_EXECUTE");
  assert.ok(safe.riskScore<=0.30);
  const fake=scoreRemoteCommand({input:{type:"CHANGE_ROUTE",parameters:{heading:270,distanceKm:1200},issuedAt:new Date("2026-01-01T03:00:00Z"),channelAuthenticated:false},operatorRole:"ADMIN",baseline,vesselState:{heading:90,speed:24,status:"WARNING"},weather:{condition:"STORM"},recentCommands:[{type:"STOP_ENGINE",decision:"BLOCK"}]});
  assert.equal(fake.decision,"BLOCK");
  assert.equal(fake.riskFactors.authorityCheck.score,1);
  assert.match(fake.riskFactors.authorityCheck.reasons[0],/failed origin authentication/);
});

test("ROCShield authenticator codes verify only inside the accepted TOTP window", () => {
  const secret=generateSecret();
  const now=Date.parse("2026-01-01T00:00:00Z");
  const code=generateTotp(secret,now);
  assert.equal(verifyTotp(secret,code,now),true);
  assert.equal(verifyTotp(secret,"000000",now),code==="000000");
  assert.equal(verifyTotp(secret,code,now+120000),false);
});

test("RecoveryShield requires all three ransomware signals for automatic containment", () => {
  const suspicious=analyzeFileActivity({modificationsPerMinute:450,directoriesAffected:8,extensionsObserved:[],cpuPercent:35,ioPercent:40});
  assert.equal(suspicious.classification,"SUSPICIOUS");
  assert.equal(suspicious.signals.massModificationBurst,true);
  const confirmed=analyzeFileActivity({modificationsPerMinute:640,directoriesAffected:12,extensionsObserved:[".locked","encrypted"],cpuPercent:96,ioPercent:94});
  assert.equal(confirmed.classification,"RANSOMWARE_CONFIRMED");
  assert.equal(confirmed.confidence,98);
  assert.equal(confirmed.signals.signalCount,3);
});

test("RecoveryShield encrypted snapshots authenticate and detect tampering", () => {
  const createdAt=new Date("2026-01-01T00:00:00Z");
  const encrypted=encryptPayload({vessel:{status:"ONLINE"},devices:[{deviceId:"EDGE-1"}]},"vessel-test",createdAt);
  const snapshot={vessel:"vessel-test",encryptedPayload:encrypted.encryptedPayload,iv:encrypted.iv,authTag:encrypted.authTag,sha256:encrypted.plaintextHash,encryption:{keyId:encrypted.keyId}};
  const verified=decryptPayload(snapshot);
  assert.equal(verified.verified,true);
  assert.equal(verified.payload.devices[0].deviceId,"EDGE-1");
  assert.throws(()=>decryptPayload({...snapshot,encryptedPayload:Buffer.from("tampered").toString("base64")}));
});

test("Unified threat intelligence deduplicates canonical privacy-safe vectors", () => {
  const first=fingerprintFor("ATTACK_PATTERN","stage-signature",{stages:["RECON","EXFILTRATION"],confidenceBand:"HIGH"});
  const reordered=fingerprintFor("ATTACK_PATTERN","stage-signature",{confidenceBand:"HIGH",stages:["RECON","EXFILTRATION"]});
  assert.equal(first,reordered);
  assert.equal(first,fingerprintFor("ATTACK_PATTERN","stage-signature",{rawTelemetry:"must-not-affect-deduplication"}));
  assert.notEqual(first,fingerprintFor("ATTACK_PATTERN","different-signature",{confidenceBand:"HIGH",stages:["RECON","EXFILTRATION"]}));
  assert.equal(fingerprintFor("DOMAIN","EVIL.EXAMPLE",{}),fingerprintFor("DOMAIN","evil.example",{}));
});

test("Compliance evidence hashes are deterministic and role permissions remain least privilege", () => {
  assert.equal(hashContent({b:2,a:{z:3,y:1}}),hashContent({a:{y:1,z:3},b:2}));
  assert.notEqual(hashContent({records:[1,2]}),hashContent({records:[1,3]}));
  assert.ok(getPermissionsForRole("COMPLIANCE_AUDITOR").includes(PERMISSIONS.THREAT_INTELLIGENCE_VIEW));
  assert.ok(!getPermissionsForRole("COMPLIANCE_AUDITOR").includes(PERMISSIONS.THREAT_INTELLIGENCE_MANAGE));
  assert.ok(getPermissionsForRole("FLEET_MANAGER").includes(PERMISSIONS.FLEET_LEARNING_MANAGE));
});

test("ML training uses reproducible labelled data and an unseen holdout evaluation", () => {
  const first=generateDataset({module:"GHOSTTRACE",sampleCount:400,seed:2026});
  const second=generateDataset({module:"GHOSTTRACE",sampleCount:400,seed:2026});
  assert.equal(first.hash,second.hash);
  assert.equal(first.rows.length,400);
  const split=300;
  const artifact=trainLogisticRegression({rows:first.rows.slice(0,split),featureNames:first.featureNames});
  const metrics=evaluateArtifact(artifact,first.rows.slice(split));
  assert.ok(metrics.precision>=0.9);
  assert.ok(metrics.recall>=0.85);
  assert.equal(metrics.confusionMatrix.truePositive+metrics.confusionMatrix.trueNegative+metrics.confusionMatrix.falsePositive+metrics.confusionMatrix.falseNegative,100);
  assert.ok(predictProbability(artifact,{deadReckoning:.95,impossibleSpeed:.9,physicalMotionMismatch:.95,aisCrossReference:.9,headingMismatch:.8,speedMismatch:.8})>predictProbability(artifact,{deadReckoning:.05,impossibleSpeed:.02,physicalMotionMismatch:.03,aisCrossReference:.04,headingMismatch:.08,speedMismatch:.05}));
});

test("EdgeArmor uses device link evidence and ML observations reject incomplete features", () => {
  const sample=normalizeTelemetrySample({vessel:"507f1f77bcf86cd799439011",latitude:18.94,longitude:72.835,gpsSignal:3,sensorNode:{deviceId:"EDGE-1",linkQuality:96}});
  assert.equal(sample.sensorNode.linkQuality,96);
  assert.equal(evaluateDeviceHealth({signalStrength:sample.sensorNode.linkQuality}).riskScore,0);
  assert.equal(runtimeFeatures.EDGEARMOR({deviceStatus:"ONLINE",signalStrength:null,temperature:null,reportedFirmware:"unknown",approvedFirmware:"unknown"}).signalAnomaly,0);
  assert.throws(()=>normalizeTelemetrySample({vessel:"507f1f77bcf86cd799439011",latitude:18.94,longitude:72.835,sensorNode:{deviceId:"EDGE-1",linkQuality:101}}));
  assert.throws(()=>normalizeFeatures("EDGEARMOR",{heartbeatAnomaly:0}));
});

test("ML scores retain device, attack-sequence and command safety gates", () => {
  const inference={modelKey:"TEST_MODEL",version:1,probability:.99};
  const healthy=evaluateDeviceHealth({deviceStatus:"ONLINE",signalStrength:95,temperature:35});
  applyMlDeviceRisk(healthy,inference);
  assert.equal(healthy.effectiveStatus,"ONLINE");
  const suspicious=evaluateDeviceHealth({deviceStatus:"WARNING",signalStrength:30,temperature:60});
  applyMlDeviceRisk(suspicious,inference);
  assert.equal(suspicious.effectiveStatus,"OFFLINE");
  const start=Date.parse("2026-01-01T00:00:00Z");
  const events=["RECON","CREDENTIAL_ATTACK","LATERAL_MOVEMENT","EXFILTRATION"].map((stage,index)=>({stage,eventKind:["NETWORK_SCAN","AUTH_FAILURE","PRIVILEGE_ESCALATION","EXFILTRATION"][index],timestamp:new Date(start+index*60000)}));
  const incomplete=analyzeAttackSequence(events.slice(0,3));
  applyMlAttackRisk(incomplete,inference);
  assert.notEqual(incomplete.classification,"AUTONOMOUS_SUSPECTED");
  const humanPaced=analyzeAttackSequence(events);
  applyMlAttackRisk(humanPaced,inference);
  assert.notEqual(humanPaced.classification,"AUTONOMOUS_SUSPECTED");
  const fast=analyzeAttackSequence(events.map((event,index)=>({...event,timestamp:new Date(start+index*1000)})));
  applyMlAttackRisk(fast,inference);
  assert.equal(fast.classification,"AUTONOMOUS_SUSPECTED");
  const input={type:"SET_SPEED",parameters:{speed:12},issuedAt:new Date("2026-01-01T10:00:00Z"),channelAuthenticated:true};
  const baseline={totalCommands:20,commandTypeCounts:{SET_SPEED:10},hourCounts:{"10":5}};
  const authorized=scoreRemoteCommand({input,operatorRole:"ROC_OPERATOR",baseline,vesselState:{status:"ONLINE"}});
  applyMlCommandRisk(authorized,inference);
  assert.equal(authorized.decision,"HOLD");
  assert.equal(authorized.status,"PENDING_APPROVAL");
  const unauthorized=scoreRemoteCommand({input:{...input,channelAuthenticated:false},operatorRole:"ROC_OPERATOR",baseline,vesselState:{status:"ONLINE"}});
  applyMlCommandRisk(unauthorized,inference);
  assert.equal(unauthorized.decision,"BLOCK");
});

test("platform hardening rejects operator injection and exports bounded metrics", () => {
  assert.equal(findDangerousKey(JSON.parse('{"filter":{"$where":"sleep(1000)"}}')),"$where");
  assert.equal(findDangerousKey(JSON.parse('{"__proto__":{"polluted":true}}')),"__proto__");
  assert.equal(findDangerousKey({safe:{nested:"value"}}),null);
  observeOperation("test_detection",12.5,{confidence:.82});
  const metric=observabilitySnapshot().operations.find(item=>item.name==="test_detection");
  assert.equal(metric.count,1);
  assert.match(prometheus(),/marineaegis_operation_total\{name="test_detection"\} 1/);
});

test("offline operations retain events for seven days and throttle reconnect batches", () => {
  assert.deepEqual(MODES,["CONNECTED","LIMITED","MINIMAL","OFFLINE"]);
  assert.equal(RETENTION_MS,7*24*60*60*1000);
  assert.ok(SEVERITY_PRIORITY.CRITICAL>SEVERITY_PRIORITY.HIGH);
  assert.ok(SEVERITY_PRIORITY.HIGH>SEVERITY_PRIORITY.LOW);
  assert.equal(syncBatchLimitForMode("MINIMAL"),10);
  assert.equal(syncBatchLimitForMode("LIMITED"),50);
  assert.equal(syncBatchLimitForMode("CONNECTED"),500);
  assert.ok(getPermissionsForRole("NETWORK_SECURITY").includes(PERMISSIONS.CONNECTIVITY_MANAGE));
  assert.ok(!getPermissionsForRole("COMPLIANCE_AUDITOR").includes(PERMISSIONS.CONNECTIVITY_MANAGE));
});

test("Explain Why uses real evidence, exposes ML provenance and changes action by role", () => {
  const alert={_id:"alert-1",module:"GHOSTTRACE",type:"GPS_SPOOFING",confidence:91,message:"navigation mismatch",evidence:{signalsEvaluated:{positionDeltaMeters:684,mlInference:{modelKey:"GHOSTTRACE_SPECIALIZED_MODEL",version:3,probability:.914,engine:"PYTHON_SPECIALIZED",algorithm:"ISOLATION_FOREST_LSTM",componentScores:{isolationForest:.88,lstm:.93}}}},explanation:null,explanationFeedback:[]};
  const explanation=ensureExplanation(alert);
  assert.match(explanation.whatCausedIt,/684/);
  assert.equal(explanation.decisionSupport.used,true);
  assert.equal(explanation.decisionSupport.probability,91.4);
  const bridge=presentAlertForRole(alert,"BRIDGE_CREW","user-1");
  const analyst=presentAlertForRole(alert,"NETWORK_SECURITY","user-1");
  assert.match(bridge.explanation.recommendedAction,/AIS/);
  assert.notEqual(bridge.explanation.recommendedAction,analyst.explanation.recommendedAction);
});

test("GhostTrace applies vessel-class policy, rolling baseline statistics and slow-drift detection", () => {
  assert.equal(effectiveThreshold({vesselType:"TANKER"},{classThresholds:{TANKER:.64}}),.64);
  assert.equal(effectiveThreshold({vesselType:"TANKER",ghostTracePolicy:{alertThreshold:.6}},{classThresholds:{TANKER:.64}}),.6);
  const stats=navigationMetric([10,12,14,16,18,20]);
  assert.equal(stats.mean,15);
  assert.ok(stats.p95>=18);
  const start=Date.parse("2026-01-01T00:00:00Z");
  const drift=analyzeSlowDrift([10,55,105,160,220,280].map((gap,index)=>({at:new Date(start+index*30*60*1000),gap})),{minimumSamples:6,minimumDurationMinutes:30,minimumNetDriftMeters:150,minimumSlopeMetersPerHour:30});
  assert.equal(drift.detected,true);
  assert.ok(drift.score>=.7);
  assert.match(drift.reason,/persistently/);
  const previous={latitude:18,longitude:72,speed:10,heading:90,sourceTimestamp:new Date("2026-01-01T02:29:50Z")};
  const analysis=analyzeGhostTrace({latitude:18,longitude:72.00049,speed:10,heading:90,timestamp:new Date("2026-01-01T02:30:00Z"),motion:{motionDetected:true},navigationReference:{aisLatitude:18,aisLongitude:72.00049,gyroHeading:90,simulatedSpeed:10}},previous,.7,{slowDrift:drift});
  assert.equal(analysis.detected,true);
  assert.equal(analysis.alertType,"SLOW_CUMULATIVE_DRIFT");
  assert.match(analysis.explanation.whatCausedIt,/grew by 270 metres/);
});

test("core detection engines stay inside local performance budgets", () => {
  const started=performance.now();
  for(let index=0;index<1000;index+=1){
    scoreRemoteCommand({input:{type:"SET_HEADING",parameters:{heading:index%360},issuedAt:new Date("2026-01-01T10:00:00Z"),channelAuthenticated:true},operatorRole:"ROC_OPERATOR",baseline:{totalCommands:20,commandTypeCounts:{SET_HEADING:10},hourCounts:{"10":5}},vesselState:{heading:90,speed:12,status:"ONLINE"},recentCommands:[]});
  }
  assert.ok(performance.now()-started<500,"1000 local ROCShield scores should complete within 500ms");
});
