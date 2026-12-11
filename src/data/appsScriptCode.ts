export const LATEST_GAS_VERSION = 'v2.3.0';
export const LATEST_GAS_UPDATED_AT = '11 ธ.ค. 2569';

export const LATEST_GAS_CHANGELOG: string[] = [
  'เพิ่มแท็บชีต "ทะเบียนถนนท้องถิ่น" รองรับการสำรองข้อมูลและซิงค์สายทางถนน/ทางหลวงท้องถิ่น (หน่วยเมตร + พิกัด + JSON)',
  'จัดระเบียบโฟลเดอร์ไฟล์แนบ Google Drive เป็น 2 ชั้นอัตโนมัติ: ปีงบประมาณ <ปี> / <รหัสโครงการ> (เช่น ปีงบประมาณ 2569 / ถ.69-001)',
  'รองรับคำสั่ง action: "trashFile" สำหรับสั่งย้ายไฟล์แนบใน Google Drive ลงถังขยะ (setTrashed(true)) จากหน้าระบบโดยตรง',
  'รวมระบบซิงค์ทะเบียนโครงการ (Projects), คำร้องซ่อมแซม (RepairRequests), ทะเบียนถนนท้องถิ่น (LocalRoads) และคิวสารบรรณครบจบในไฟล์เดียว'
];

/**
 * Single Source of Truth for the complete Google Apps Script (Code.gs).
 * Update this file whenever new backend endpoints or GAS features are added.
 */
export const LATEST_FULL_GAS_CODE = String.raw`// ============================================================================
// Google Apps Script (Code.gs) - ระบบบริหารงานโครงการ กองช่าง อบต.ไร่ใต้
// เวอร์ชันล่าสุด: v2.3.0 (เพิ่มซิงค์ทะเบียนถนน/ทางหลวงท้องถิ่น + Drive 2 ชั้น + ย้ายไฟล์ลงถังขยะ)
// วิธีใช้งาน: คัดลอกโค้ดทั้งหมดนี้วางทับไฟล์ Code.gs เดิม แล้วกด
// Deploy > Manage deployments > แก้ไข (รูปดินสอ) > Version: New version > Deploy
// ============================================================================

const SHEET_NAME = 'ทะเบียนโครงการ';
const REPAIR_SHEET_NAME = 'ทะเบียนคำร้องซ่อมแซม';
const LOCAL_ROAD_SHEET_NAME = 'ทะเบียนถนนท้องถิ่น';
const DRIVE_FOLDER_NAME = 'เอกสารโครงการกองช่าง_อบต.ไร่ใต้';
const SARABAN_QUEUE_SHEET_NAME = 'SarabanQueue';
const SARABAN_QUEUE_HEADERS = [
  'queueId', 'idempotencyKey', 'createdAt', 'projectId', 'projectCode',
  'fiscalYear', 'docCategory', 'bookNo', 'bookDate', 'subject',
  'payloadJson', 'fileName', 'fileUrl', 'fileSize', 'mimeType',
  'submittedBy', 'queueStatus', 'reviewedBy', 'reviewedAt', 'rejectReason'
];

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'getProjects';

    if (action === 'ping') {
      return createJsonResponse({
        status: 'success',
        version: '2.3.0',
        message: 'Google Apps Script API พร้อมทำงาน',
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'getProjects') {
      const projects = readProjectsFromSheet();
      return createJsonResponse({
        status: 'success',
        count: projects.length,
        data: projects,
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'getRepairRequests') {
      return handleGetRepairRequests_((e && e.parameter) || {});
    }

    if (action === 'getLocalRoads') {
      return handleGetLocalRoads_((e && e.parameter) || {});
    }

    if (action === 'getProjectOptions') {
      return handleGetProjectOptions_(e);
    }

    if (action === 'getSarabanQueue') {
      return handleGetSarabanQueue_(e);
    }

    return createJsonResponse({ status: 'error', message: 'Unknown GET action: ' + action });
  } catch (err) {
    return createJsonResponse({ status: 'error', message: err.toString() });
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return createJsonResponse({ status: 'error', message: 'No POST data received' });
    }

    var payload;
    try {
      payload = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return createJsonResponse({ status: 'error', message: 'Invalid JSON body: ' + parseErr.toString() });
    }

    const action = payload.action;

    if (action === 'ping') {
      return createJsonResponse({
        status: 'success',
        version: '2.3.0',
        message: 'Pong',
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'getProjects') {
      const projects = readProjectsFromSheet();
      return createJsonResponse({ status: 'success', count: projects.length, data: projects });
    }

    if (action === 'syncProjects' || action === 'saveProjects') {
      const lock = LockService.getScriptLock();
      lock.waitLock(15000);
      try {
        const projects = payload.projects || [];
        const count = writeProjectsToSheet(projects);
        return createJsonResponse({
          status: 'success',
          message: 'บันทึกข้อมูลโครงการเข้า Google Sheet สำเร็จ',
          count: count,
          timestamp: new Date().toISOString()
        });
      } finally {
        lock.releaseLock();
      }
    }

    if (action === 'getRepairRequests') {
      return handleGetRepairRequests_(payload);
    }

    if (action === 'syncRepairRequests' || action === 'saveRepairRequests') {
      return handleSyncRepairRequests_(payload);
    }

    if (action === 'getLocalRoads') {
      return handleGetLocalRoads_(payload);
    }

    if (action === 'syncLocalRoads' || action === 'saveLocalRoads') {
      return handleSyncLocalRoads_(payload);
    }

    if (action === 'uploadFile') {
      const uploadRes = saveFileToDrive(payload);
      return createJsonResponse({
        status: 'success',
        message: 'อัปโหลดไฟล์เข้า Google Drive สำเร็จ',
        fileUrl: uploadRes.fileUrl,
        fileId: uploadRes.fileId,
        fileName: uploadRes.fileName,
        folderId: uploadRes.folderId,
        folderName: uploadRes.folderName
      });
    }

    if (action === 'trashFile') {
      return handleTrashDriveFile_(payload);
    }

    if (action === 'getProjectOptions') {
      return handleGetProjectOptions_({ parameter: payload });
    }

    if (action === 'pushSarabanQueue') {
      return handlePushSarabanQueue_(payload);
    }

    if (action === 'getSarabanQueue') {
      return handleGetSarabanQueue_({ parameter: payload });
    }

    if (action === 'resolveSarabanQueue') {
      return handleResolveSarabanQueue_(payload);
    }

    if (action === 'deleteSarabanQueue') {
      return handleDeleteSarabanQueue_(payload);
    }

    return createJsonResponse({ status: 'error', message: 'Unknown POST action: ' + action });
  } catch (err) {
    return createJsonResponse({ status: 'error', message: err.toString() });
  }
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================================
// 1. ทะเบียนโครงการ (Projects)
// ============================================================================

function readProjectsFromSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    return [];
  }

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    return [];
  }

  const headers = data[0];
  const jsonColIdx = headers.indexOf('ข้อมูลระบบฉบับเต็ม (JSON)');

  const projects = [];
  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    if (!row[0] && !row[2]) continue;

    let project = null;
    if (jsonColIdx >= 0 && row[jsonColIdx]) {
      try {
        project = JSON.parse(row[jsonColIdx]);
      } catch (e) {
        project = null;
      }
    }

    if (!project) {
      project = {
        id: 'proj-' + (row[0] || r),
        projectCode: String(row[0] || ''),
        fiscalYear: Number(row[1]) || 2569,
        name: String(row[2] || ''),
        budgetCategory: String(row[3] || 'งบประมาณรายจ่าย'),
        approvedBudget: Number(row[4]) || 0,
        contractAmount: Number(row[5]) || 0,
        contractNo: String(row[6] || ''),
        startDate: row[7] ? String(row[7]) : '',
        endDate: row[8] ? String(row[8]) : '',
        contractorName: String(row[9] || ''),
        responsiblePerson: String(row[10] || ''),
        supervisorName: String(row[11] || ''),
        status: String(row[12] || 'not_started'),
        progressPercent: Number(row[13]) || 0,
        location: String(row[14] || ''),
        description: String(row[15] || ''),
        attachments: [],
        torCommittees: [],
        inspectCommittees: [],
        workNotices: [],
        deliveries: [],
        inspections: [],
        disbursements: [],
        remunerations: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    }

    projects.push(project);
  }

  return projects;
}

function writeProjectsToSheet(projects) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  sheet.clear();

  const headers = [
    'รหัสโครงการ',
    'ปีงบประมาณ',
    'ชื่อโครงการ',
    'หมวดงบประมาณ',
    'งบอนุมัติ (บาท)',
    'วงเงินสัญญา (บาท)',
    'เลขที่สัญญา',
    'วันที่เริ่มสัญญา',
    'วันที่สิ้นสุดสัญญา',
    'ผู้รับจ้าง',
    'ผู้รับผิดชอบโครงการ',
    'ผู้ควบคุมงาน',
    'สถานะโครงการ',
    'ความคืบหน้า (%)',
    'สถานที่ดำเนินการ',
    'รายละเอียดโครงการ',
    'จำนวนเอกสารแนบ',
    'ลิงก์ไฟล์ Google Drive',
    'ข้อมูลระบบฉบับเต็ม (JSON)',
    'วันที่ปรับปรุงล่าสุด'
  ];

  const rows = [headers];

  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    const attachments = p.attachments || [];
    const attLinks = attachments.map(function (a) {
      return (a.name || 'ไฟล์') + ': ' + (a.url || '');
    }).join('\n');

    rows.push([
      p.projectCode || '',
      p.fiscalYear || '',
      p.name || '',
      p.budgetCategory || '',
      p.approvedBudget || 0,
      p.contractAmount || 0,
      p.contractNo || '',
      p.startDate || '',
      p.endDate || '',
      p.contractorName || '',
      p.responsiblePerson || '',
      p.supervisorName || '',
      p.status || 'not_started',
      p.progressPercent || 0,
      p.location || '',
      p.description || '',
      attachments.length,
      attLinks,
      JSON.stringify(p),
      new Date().toLocaleString('th-TH')
    ]);
  }

  sheet.getRange(1, 1, rows.length, headers.length).setValues(rows);

  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground('#065f46');
  headerRange.setFontColor('#ffffff');
  headerRange.setFontWeight('bold');
  sheet.setFrozenRows(1);

  return projects.length;
}

// ============================================================================
// 2. ทะเบียนคำร้อง/งานซ่อมแซม (Repair Requests)
// ============================================================================

function handleGetRepairRequests_(params) {
  const sheetName = (params && params.sheetName) || REPAIR_SHEET_NAME;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    return createJsonResponse({
      status: 'success',
      sheetExists: false,
      count: 0,
      data: [],
      timestamp: new Date().toISOString()
    });
  }

  const items = readRepairRequestsFromSheet_(sheet);
  return createJsonResponse({
    status: 'success',
    sheetExists: true,
    count: items.length,
    data: items,
    timestamp: new Date().toISOString()
  });
}

function handleSyncRepairRequests_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheetName = (payload && payload.sheetName) || REPAIR_SHEET_NAME;
    const items = Array.isArray(payload && payload.repairRequests)
      ? payload.repairRequests
      : [];
    const count = writeRepairRequestsToSheet_(items, sheetName);
    return createJsonResponse({
      status: 'success',
      message: 'บันทึกข้อมูลคำร้องซ่อมแซมเข้า Google Sheet สำเร็จ',
      count: count,
      timestamp: new Date().toISOString()
    });
  } finally {
    lock.releaseLock();
  }
}

function readRepairRequestsFromSheet_(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    return [];
  }

  const headers = data[0].map(function (h) {
    return String(h || '').trim();
  });
  const jsonColIdx = headers.indexOf('ข้อมูลระบบฉบับเต็ม (JSON)');
  const items = [];

  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    if (!row[0] && !row[5]) continue;

    let parsed = null;
    if (jsonColIdx >= 0 && row[jsonColIdx]) {
      try {
        parsed = JSON.parse(String(row[jsonColIdx]));
      } catch (e) {
        parsed = null;
      }
    }

    if (!parsed) {
      parsed = {
        id: 'rep-' + (row[0] || r),
        requestCode: String(row[0] || ''),
        fiscalYear: Number(row[1]) || 2569,
        obtReceiveNo: String(row[2] || ''),
        engReceiveNo: String(row[3] || ''),
        channel: 'walk_in',
        petitionDate: normalizeIsoDateGas_(row[4]),
        subject: String(row[5] || ''),
        roadName: String(row[6] || ''),
        villageNo: String(row[7] || ''),
        roadType: String(row[8] || 'gravel'),
        requesterName: String(row[9] || ''),
        requesterPhone: String(row[10] || ''),
        problemDetails: String(row[5] || ''),
        urgency: String(row[11] || 'normal'),
        status: String(row[12] || 'received'),
        assignedStaff: String(row[13] || ''),
        estimatedBudget: Number(row[14]) || 0,
        repairCompletedDate: normalizeIsoDateGas_(row[15]),
        attachments: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    }

    if (parsed && parsed.id) {
      items.push(parsed);
    }
  }

  return items;
}

function writeRepairRequestsToSheet_(items, sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(sheetName || REPAIR_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName || REPAIR_SHEET_NAME);
  }

  sheet.clear();

  const headers = [
    'รหัสคำร้อง',
    'ปีงบประมาณ',
    'เลขรับ อบต.',
    'เลขรับกองช่าง',
    'วันที่ยื่นคำร้อง',
    'เรื่อง/หัวข้อคำร้อง',
    'สายถนน/สถานที่',
    'หมู่ที่',
    'ประเภทผิวทาง',
    'ผู้ยื่นคำร้อง',
    'เบอร์โทรผู้ยื่น',
    'ความเร่งด่วน',
    'สถานะ',
    'ผู้รับผิดชอบ',
    'งบซ่อมแซม (บาท)',
    'วันที่แล้วเสร็จ',
    'จำนวนไฟล์แนบ',
    'ลิงก์ไฟล์ Google Drive',
    'ข้อมูลระบบฉบับเต็ม (JSON)',
    'วันที่ปรับปรุงล่าสุด'
  ];

  const rows = [headers];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const attachments = item.attachments || [];
    const attLinks = attachments.map(function (a) {
      return (a.name || 'ไฟล์') + ': ' + (a.url || '');
    }).join('\n');

    rows.push([
      item.requestCode || '',
      item.fiscalYear || '',
      item.obtReceiveNo || '',
      item.engReceiveNo || '',
      item.petitionDate || '',
      item.subject || '',
      item.roadName || '',
      item.villageNo || '',
      item.roadType || '',
      item.requesterName || '',
      item.requesterPhone || '',
      item.urgency || 'normal',
      item.status || 'received',
      item.assignedStaff || '',
      item.estimatedBudget || 0,
      item.repairCompletedDate || '',
      attachments.length,
      attLinks,
      JSON.stringify(item),
      new Date().toLocaleString('th-TH')
    ]);
  }

  sheet.getRange(1, 1, rows.length, headers.length).setValues(rows);

  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground('#155d96');
  headerRange.setFontColor('#ffffff');
  headerRange.setFontWeight('bold');
  sheet.setFrozenRows(1);

  return items.length;
}

// ============================================================================
// 2.5 ทะเบียนถนน / ทางหลวงท้องถิ่น (Local Roads)
// ============================================================================

function handleGetLocalRoads_(params) {
  const sheetName = (params && params.sheetName) || LOCAL_ROAD_SHEET_NAME;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    return createJsonResponse({
      status: 'success',
      sheetExists: false,
      count: 0,
      data: [],
      timestamp: new Date().toISOString()
    });
  }

  const items = readLocalRoadsFromSheet_(sheet);
  return createJsonResponse({
    status: 'success',
    sheetExists: true,
    count: items.length,
    data: items,
    timestamp: new Date().toISOString()
  });
}

function handleSyncLocalRoads_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheetName = (payload && payload.sheetName) || LOCAL_ROAD_SHEET_NAME;
    const items = Array.isArray(payload && payload.localRoads)
      ? payload.localRoads
      : [];
    const count = writeLocalRoadsToSheet_(items, sheetName);
    return createJsonResponse({
      status: 'success',
      message: 'บันทึกข้อมูลทะเบียนถนนท้องถิ่นเข้า Google Sheet สำเร็จ',
      count: count,
      timestamp: new Date().toISOString()
    });
  } finally {
    lock.releaseLock();
  }
}

function readLocalRoadsFromSheet_(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    return [];
  }

  const headers = data[0].map(function (h) {
    return String(h || '').trim();
  });
  const jsonColIdx = headers.indexOf('ข้อมูลระบบฉบับเต็ม (JSON)');
  const items = [];

  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    if (!row[0] && !row[1] && !row[4]) continue;

    let parsed = null;
    if (jsonColIdx >= 0 && row[jsonColIdx]) {
      try {
        parsed = JSON.parse(String(row[jsonColIdx]));
      } catch (e) {
        parsed = null;
      }
    }

    if (!parsed) {
      const seqNum = Number(row[0]) || r;
      parsed = {
        id: String(row[1] || ('road-' + ('000' + seqNum).slice(-3))),
        sequenceNo: seqNum,
        province: 'อุบลราชธานี',
        district: 'พิบูลมังสาหาร',
        localOrg: 'อบต.ไร่ใต้',
        hasRegistry: String(row[2] || '').trim() === 'มีทะเบียน' || String(row[2] || '').trim() === 'มี',
        highwayCode: String(row[3] || '').trim() === '-' ? '' : String(row[3] || '').trim(),
        roadName: String(row[4] || '').trim() === '-' ? '' : String(row[4] || '').trim(),
        roadClass: String(row[5] || '').trim() === '-' ? '' : String(row[5] || '').trim(),
        villageName: String(row[6] || '').trim() === '-' ? '' : String(row[6] || '').trim(),
        villageNo: String(row[7] || '').trim() === '-' ? '' : String(row[7] || '').trim(),
        widthMeters: row[8] === '' || row[8] === '-' ? null : Number(row[8]),
        lanes: row[9] === '' || row[9] === '-' ? null : Number(row[9]),
        totalLengthMeters: Number(row[10]) || 0,
        surfaceMeters: {
          concrete: Number(row[11]) || 0,
          reinforcedConcrete: Number(row[12]) || 0,
          asphalt: Number(row[13]) || 0,
          paraAsphalt: Number(row[14]) || 0,
          crushedRock: Number(row[15]) || 0,
          gravel: Number(row[16]) || 0,
          other: Number(row[17]) || 0
        },
        establishmentType: String(row[18] || '').trim(),
        startLat: String(row[19] || '').trim(),
        startLng: String(row[20] || '').trim(),
        endLat: String(row[21] || '').trim(),
        endLng: String(row[22] || '').trim(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    }

    if (parsed && parsed.id) {
      items.push(parsed);
    }
  }

  return items;
}

function writeLocalRoadsToSheet_(items, sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(sheetName || LOCAL_ROAD_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName || LOCAL_ROAD_SHEET_NAME);
  }

  sheet.clear();

  const headers = [
    'ลำดับ',
    'รหัสระบบ (ID)',
    'ทะเบียนทางหลวงท้องถิ่น',
    'เลขรหัสทางหลวงท้องถิ่น',
    'ชื่อถนน',
    'ประเภทสายทาง',
    'หมู่บ้าน/ชุมชน',
    'หมู่ที่',
    'ความกว้างเฉลี่ย (ม.)',
    'จำนวนเลน',
    'ระยะทางรวม (เมตร)',
    'คอนกรีต (ม.)',
    'คสล. (ม.)',
    'ลาดยาง (ม.)',
    'ลาดยางพารา (ม.)',
    'หินคลุก (ม.)',
    'ลูกรัง (ม.)',
    'อื่นๆ (ม.)',
    'ประเภทการจัดตั้ง',
    'ละติจูดเริ่มต้น',
    'ลองจิจูดเริ่มต้น',
    'ละติจูดสิ้นสุด',
    'ลองจิจูดสิ้นสุด',
    'ข้อมูลระบบฉบับเต็ม (JSON)',
    'วันที่ปรับปรุงล่าสุด'
  ];

  const rows = [headers];
  const nowStr = new Date().toLocaleString('th-TH');

  for (let i = 0; i < items.length; i++) {
    const r = items[i];
    const sm = r.surfaceMeters || {};
    rows.push([
      r.sequenceNo || (i + 1),
      r.id || '',
      r.hasRegistry ? 'มีทะเบียน' : 'ไม่มีทะเบียน',
      r.highwayCode || '',
      r.roadName || '',
      r.roadClass || '',
      r.villageName || '',
      r.villageNo || '',
      r.widthMeters != null ? r.widthMeters : '',
      r.lanes != null ? r.lanes : '',
      r.totalLengthMeters || 0,
      sm.concrete || 0,
      sm.reinforcedConcrete || 0,
      sm.asphalt || 0,
      sm.paraAsphalt || 0,
      sm.crushedRock || 0,
      sm.gravel || 0,
      sm.other || 0,
      r.establishmentType || '',
      r.startLat || '',
      r.startLng || '',
      r.endLat || '',
      r.endLng || '',
      JSON.stringify(r),
      nowStr
    ]);
  }

  sheet.getRange(1, 1, rows.length, headers.length).setValues(rows);

  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground('#1e3a8a');
  headerRange.setFontColor('#ffffff');
  headerRange.setFontWeight('bold');
  sheet.setFrozenRows(1);

  return items.length;
}

// ============================================================================
// 3. จัดการไฟล์ Google Drive (แยกโฟลเดอร์ปีงบประมาณ > รหัสโครงการ + ย้ายลงถังขยะ)
// ============================================================================

function sanitizeDriveSubfolderName_(name) {
  return String(name || '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 120);
}

function getOrCreateDriveSubfolder_(parentFolder, subFolderName) {
  const cleanName = sanitizeDriveSubfolderName_(subFolderName);
  if (!cleanName || cleanName === DRIVE_FOLDER_NAME || cleanName === parentFolder.getName()) {
    return parentFolder;
  }
  const existing = parentFolder.getFoldersByName(cleanName);
  if (existing.hasNext()) {
    return existing.next();
  }
  return parentFolder.createFolder(cleanName);
}

function saveFileToDrive(payload) {
  const fileName = payload.fileName || ('เอกสารแนบ_' + Date.now() + '.pdf');
  const mimeType = payload.mimeType || 'application/pdf';
  const fileData = payload.fileData;
  const folderId = payload.folderId ? String(payload.folderId).trim() : '';
  const rawYearFolder =
    (payload.yearFolderName && String(payload.yearFolderName).trim()) ||
    (payload.fiscalYear ? 'ปีงบประมาณ ' + String(payload.fiscalYear).trim() : '');
  const rawSubFolder = payload.subFolderName || payload.projectCode || payload.folderName || '';

  if (!fileData) {
    throw new Error('ไม่พบข้อมูลไฟล์ (fileData)');
  }

  let parentFolder = null;
  if (folderId) {
    try {
      parentFolder = DriveApp.getFolderById(folderId);
    } catch (e) {
      parentFolder = null;
    }
  }

  if (!parentFolder) {
    const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
    if (folders.hasNext()) {
      parentFolder = folders.next();
    } else {
      parentFolder = DriveApp.createFolder(DRIVE_FOLDER_NAME);
    }
  }

  // ชั้นที่ 1: โฟลเดอร์ปีงบประมาณภายใต้โฟลเดอร์หลัก (เช่น ปีงบประมาณ 2569)
  const yearFolder = rawYearFolder
    ? getOrCreateDriveSubfolder_(parentFolder, rawYearFolder)
    : parentFolder;

  // ชั้นที่ 2: โฟลเดอร์ย่อยตามรหัสโครงการ/รหัสคำร้อง ภายใต้ปีงบประมาณ (เช่น ถ.69-001)
  const targetFolder = getOrCreateDriveSubfolder_(yearFolder, rawSubFolder);

  const decodedBytes = Utilities.base64Decode(fileData);
  const blob = Utilities.newBlob(decodedBytes, mimeType, fileName);
  const file = targetFolder.createFile(blob);

  // กำหนดสิทธิ์ให้ทุกคนที่มีลิงก์เข้าดูไฟล์ได้ (รองรับกรณีบัญชีองค์กรจำกัดสิทธิ์ภายนอก)
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (shareErr) {
    // ข้ามหากโดเมนไม่อนุญาตให้แชร์สาธารณะ
  }

  const hasYearFolder = yearFolder.getId() !== parentFolder.getId();
  const hasSubFolder = targetFolder.getId() !== yearFolder.getId();
  const folderPath = hasYearFolder && hasSubFolder
    ? yearFolder.getName() + ' / ' + targetFolder.getName()
    : targetFolder.getName();

  return {
    fileId: file.getId(),
    fileName: file.getName(),
    fileUrl: file.getUrl(),
    folderId: targetFolder.getId(),
    folderName: folderPath
  };
}

function extractDriveFileIdGas_(fileId, fileUrl) {
  if (fileId && String(fileId).trim()) {
    return String(fileId).trim();
  }
  const u = String(fileUrl || '').trim();
  const match =
    u.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/) ||
    u.match(/\/d\/([a-zA-Z0-9_-]{10,})/) ||
    u.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  return match ? match[1] : '';
}

function handleTrashDriveFile_(payload) {
  try {
    const fileId = extractDriveFileIdGas_(payload && payload.fileId, payload && payload.fileUrl);
    if (!fileId) {
      return createJsonResponse({
        status: 'error',
        message: 'ไม่พบรหัสไฟล์ Google Drive (fileId)'
      });
    }

    const file = DriveApp.getFileById(fileId);
    const name = file.getName();
    file.setTrashed(true);

    return createJsonResponse({
      status: 'success',
      trashed: true,
      fileId: fileId,
      fileName: name,
      message: 'ย้ายไฟล์ไปยังถังขยะ Google Drive เรียบร้อยแล้ว'
    });
  } catch (err) {
    return createJsonResponse({
      status: 'error',
      message: 'ไม่สามารถย้ายไฟล์ไปถังขยะ Google Drive ได้: ' + (err && err.message ? err.message : err)
    });
  }
}

// ============================================================================
// 4. ส่วนเชื่อมต่อระบบสารบรรณ (แนวทาง B: SarabanQueue)
// ============================================================================

function normalizeIsoDateGas_(raw) {
  if (!raw) return '';
  if (raw instanceof Date) {
    return Utilities.formatDate(raw, 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  const s = String(raw).trim();
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    let yr = Number(m[1]);
    if (yr > 2400) yr -= 543;
    const mm = ('0' + Number(m[2])).slice(-2);
    const dd = ('0' + Number(m[3])).slice(-2);
    return yr + '-' + mm + '-' + dd;
  }
  return s;
}

function getOrCreateSarabanQueueSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SARABAN_QUEUE_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SARABAN_QUEUE_SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(SARABAN_QUEUE_HEADERS);
    const headerRange = sheet.getRange(1, 1, 1, SARABAN_QUEUE_HEADERS.length);
    headerRange.setBackground('#065f46');
    headerRange.setFontColor('#ffffff');
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// Endpoint 1: GET ?action=getProjectOptions&fiscalYear=all
function handleGetProjectOptions_(e) {
  const params = (e && e.parameter) || {};
  const fiscalYear = params.fiscalYear ? String(params.fiscalYear).trim() : 'all';
  const projects = readProjectsFromSheet();

  const options = [];
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    if (fiscalYear && fiscalYear !== 'all' && String(p.fiscalYear) !== fiscalYear) {
      continue;
    }
    options.push({
      id: String(p.id || ''),
      projectCode: String(p.projectCode || ''),
      fiscalYear: Number(p.fiscalYear) || 0,
      name: String(p.name || ''),
      status: String(p.status || 'not_started'),
      contractNo: String(p.contractNo || '')
    });
  }

  return createJsonResponse({
    status: 'success',
    count: options.length,
    data: options
  });
}

// Endpoint 2: POST action: "pushSarabanQueue"
function handlePushSarabanQueue_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = getOrCreateSarabanQueueSheet_();
    const values = sheet.getDataRange().getValues();
    const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).trim() : '';

    // ตรวจสอบกันส่งซ้ำ
    if (idempotencyKey && values.length > 1) {
      for (let r = 1; r < values.length; r++) {
        const existingKey = String(values[r][1] || '').trim();
        const existingStatus = String(values[r][16] || '').trim();
        if (existingKey === idempotencyKey && (existingStatus === 'pending' || existingStatus === 'approved')) {
          return createJsonResponse({
            status: 'success',
            queueId: String(values[r][0]),
            queueStatus: existingStatus,
            duplicated: true,
            message: 'รายการนี้ถูกส่งเข้าคิวไว้แล้ว (' + values[r][0] + ')'
          });
        }
      }
    }

    const now = new Date();
    const dateCode = Utilities.formatDate(now, 'Asia/Bangkok', 'yyyyMMdd');
    let seq = 1;
    for (let i = 1; i < values.length; i++) {
      if (String(values[i][0] || '').indexOf('SQ-' + dateCode + '-') === 0) {
        seq++;
      }
    }
    const queueId = 'SQ-' + dateCode + '-' + ('000' + seq).slice(-3);

    const att = body.attachment || {};
    const payloadStr = JSON.stringify(body.payload || {});
    const newRow = [
      queueId,
      idempotencyKey,
      now.toISOString(),
      String(body.projectId || ''),
      String(body.projectCode || ''),
      Number(body.fiscalYear) || '',
      String(body.docCategory || 'other'),
      String(body.bookNo || ''),
      normalizeIsoDateGas_(body.bookDate),
      String(body.subject || ''),
      payloadStr,
      String(att.fileName || ''),
      String(att.fileUrl || ''),
      Number(att.fileSize) || 0,
      String(att.mimeType || ''),
      String(body.submittedBy || ''),
      'pending',
      '',
      '',
      ''
    ];

    sheet.appendRow(newRow);
    return createJsonResponse({
      status: 'success',
      queueId: queueId,
      queueStatus: 'pending',
      duplicated: false,
      message: 'ส่งรายการเข้าคิวรอยืนยันในระบบโครงการเรียบร้อยแล้ว'
    });
  } finally {
    lock.releaseLock();
  }
}

// Endpoint 3: GET ?action=getSarabanQueue&queueStatus=pending|all
function handleGetSarabanQueue_(e) {
  const params = (e && e.parameter) || {};
  const filterStatus = params.queueStatus ? String(params.queueStatus).trim() : 'all';
  const sheet = getOrCreateSarabanQueueSheet_();
  const values = sheet.getDataRange().getValues();
  const items = [];
  let pendingCount = 0;

  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const qId = String(row[0] || '').trim();
    if (!qId) continue;

    const qStatus = String(row[16] || 'pending').trim();
    if (qStatus === 'pending') pendingCount++;
    if (filterStatus !== 'all' && qStatus !== filterStatus) continue;

    let parsedPayload = {};
    try {
      parsedPayload = row[10] ? JSON.parse(String(row[10])) : {};
    } catch (err) {
      parsedPayload = {};
    }

    items.push({
      queueId: qId,
      idempotencyKey: String(row[1] || ''),
      createdAt: row[2] instanceof Date ? row[2].toISOString() : String(row[2] || ''),
      projectId: String(row[3] || ''),
      projectCode: String(row[4] || ''),
      fiscalYear: Number(row[5]) || 0,
      docCategory: String(row[6] || 'other'),
      bookNo: String(row[7] || ''),
      bookDate: normalizeIsoDateGas_(row[8]),
      subject: String(row[9] || ''),
      payload: parsedPayload,
      fileName: String(row[11] || ''),
      fileUrl: String(row[12] || ''),
      fileSize: Number(row[13]) || 0,
      mimeType: String(row[14] || ''),
      submittedBy: String(row[15] || ''),
      queueStatus: qStatus,
      reviewedBy: String(row[17] || ''),
      reviewedAt: row[18] instanceof Date ? row[18].toISOString() : String(row[18] || ''),
      rejectReason: String(row[19] || '')
    });
  }

  items.reverse();
  return createJsonResponse({
    status: 'success',
    pendingCount: pendingCount,
    data: items
  });
}

// Endpoint 4: POST action: "resolveSarabanQueue"
function handleResolveSarabanQueue_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const queueId = String(body.queueId || '').trim();
    const decision = String(body.decision || '').trim();
    if (!queueId || (decision !== 'approve' && decision !== 'reject')) {
      return createJsonResponse({ status: 'error', message: 'Invalid queueId or decision' });
    }

    const sheet = getOrCreateSarabanQueueSheet_();
    const values = sheet.getDataRange().getValues();
    let targetRow = -1;

    for (let r = 1; r < values.length; r++) {
      if (String(values[r][0] || '').trim() === queueId) {
        targetRow = r + 1;
        break;
      }
    }

    if (targetRow < 0) {
      return createJsonResponse({ status: 'error', message: 'ไม่พบรายการคิว ' + queueId });
    }

    const nextStatus = decision === 'approve' ? 'approved' : 'rejected';
    const reviewedAt = new Date().toISOString();

    // อัปเดตโครงการใน ทะเบียนโครงการ ทันทีเมื่ออนุมัติและมี updatedProject ส่งมา
    if (decision === 'approve' && body.updatedProject && body.updatedProject.id) {
      const projects = readProjectsFromSheet();
      const idx = projects.findIndex(function (p) {
        return String(p.id) === String(body.updatedProject.id);
      });
      if (idx >= 0) {
        projects[idx] = body.updatedProject;
        writeProjectsToSheet(projects);
      }
    }

    sheet.getRange(targetRow, 17).setValue(nextStatus);
    sheet.getRange(targetRow, 18).setValue(String(body.reviewedBy || ''));
    sheet.getRange(targetRow, 19).setValue(reviewedAt);
    sheet.getRange(targetRow, 20).setValue(decision === 'reject' ? String(body.rejectReason || '') : '');

    return createJsonResponse({
      status: 'success',
      queueId: queueId,
      queueStatus: nextStatus,
      reviewedAt: reviewedAt
    });
  } finally {
    lock.releaseLock();
  }
}

// Endpoint 5: POST action: "deleteSarabanQueue"
function handleDeleteSarabanQueue_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    let queueId = String(body.queueId || '').trim();
    const idempotencyKey = String(body.idempotencyKey || '').trim();
    const sheet = getOrCreateSarabanQueueSheet_();
    const values = sheet.getDataRange().getValues();
    let targetRow = -1;
    let rowData = null;

    for (let r = 1; r < values.length; r++) {
      const rQueueId = String(values[r][0] || '').trim();
      const rIdemKey = String(values[r][1] || '').trim();
      if ((queueId && rQueueId === queueId) || (!queueId && idempotencyKey && rIdemKey === idempotencyKey)) {
        targetRow = r + 1;
        rowData = values[r];
        queueId = rQueueId;
        break;
      }
    }

    if (targetRow < 0) {
      return createJsonResponse({
        status: 'success',
        deleted: false,
        queueId: queueId,
        message: 'ไม่พบรายการคิวในชีต (อาจถูกลบไปแล้ว)'
      });
    }

    const prevStatus = String(rowData[16] || '').trim();
    const rowProjectId = String(body.projectId || rowData[3] || '').trim();
    const rowProjectCode = String(rowData[4] || '').trim();
    const rowDocCat = String(body.docCategory || rowData[6] || '').trim();
    const rowBookNo = String(rowData[7] || '').trim();
    const rowBookDate = normalizeIsoDateGas_(rowData[8]);
    const rowFileUrl = String(rowData[12] || '').trim();
    let rolledBackProject = false;

    if (prevStatus === 'approved') {
      const projects = readProjectsFromSheet();
      if (body.updatedProject && body.updatedProject.id) {
        const updIdx = projects.findIndex(function (p) {
          return String(p.id) === String(body.updatedProject.id);
        });
        if (updIdx >= 0) {
          projects[updIdx] = body.updatedProject;
          writeProjectsToSheet(projects);
          rolledBackProject = true;
        }
      } else {
        const pIdx = projects.findIndex(function (p) {
          if (rowProjectId && String(p.id) === rowProjectId) return true;
          if (rowProjectCode && String(p.projectCode || '').trim() === rowProjectCode) return true;
          return false;
        });
        if (pIdx >= 0) {
          const proj = projects[pIdx];
          proj.attachments = (proj.attachments || []).filter(function (a) {
            if (a.id === 'saraban-' + queueId) return false;
            if (rowFileUrl && a.url === rowFileUrl && String(a.id || '').indexOf('saraban-') === 0) return false;
            return true;
          });
          proj.workNotices = (proj.workNotices || []).filter(function (w) { return w.id !== 'wn-' + queueId; });
          proj.deliveries = (proj.deliveries || []).filter(function (d) { return d.id !== 'del-' + queueId; });
          proj.inspections = (proj.inspections || []).filter(function (i) { return i.id !== 'ins-' + queueId; });
          proj.disbursements = (proj.disbursements || []).filter(function (d) { return d.id !== 'dis-' + queueId; });
          proj.remunerations = (proj.remunerations || []).filter(function (r) { return r.id !== 'rem-' + queueId; });

          if (rowDocCat === 'project_approval') {
            if (proj.approvalRequestNo === rowBookNo) proj.approvalRequestNo = '';
            if (proj.approvalRequestDate === rowBookDate) proj.approvalRequestDate = '';
          }
          if (rowDocCat === 'tor_order' && proj.torOrderNo === rowBookNo) proj.torOrderNo = '';
          if (rowDocCat === 'tor_approval' && proj.torDate === rowBookDate) proj.torDate = '';
          if (rowDocCat === 'ref_price' && proj.refPriceDate === rowBookDate) proj.refPriceDate = '';
          if (rowDocCat === 'inspect_order' && proj.inspectOrderNo === rowBookNo) proj.inspectOrderNo = '';
          if (rowDocCat === 'contract' && proj.contractNo === rowBookNo) proj.contractNo = '';

          projects[pIdx] = proj;
          writeProjectsToSheet(projects);
          rolledBackProject = true;
        }
      }
    }

    sheet.deleteRow(targetRow);

    return createJsonResponse({
      status: 'success',
      deleted: true,
      queueId: queueId,
      rolledBackProject: rolledBackProject,
      message: 'ลบรายการคิวเรียบร้อยแล้ว'
    });
  } finally {
    lock.releaseLock();
  }
}`;
