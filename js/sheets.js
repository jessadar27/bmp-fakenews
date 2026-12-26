/**
 * ระบบเชื่อมต่อ Google Sheets ผ่าน Google Apps Script Web App
 * รองรับการตั้งค่า URL จาก config.js หรือหน้า "ตั้งค่าครู" (localStorage)
 * ใช้ mode: "no-cors" + Content-Type: text/plain เพื่อหลีกเลี่ยงปัญหา CORS Preflight ของ Apps Script
 */
window.BMPSheets = (function () {
  function getWebhookUrl() {
    try {
      const saved = JSON.parse(localStorage.getItem(window.BMP_CONFIG.teacherSettingsKey) || "{}");
      if (saved && saved.googleSheetsUrl) return saved.googleSheetsUrl.trim();
    } catch (_) {}
    return (window.BMP_CONFIG.googleSheetsUrl || "").trim();
  }

  function saveWebhookUrl(url) {
    try {
      const saved = JSON.parse(localStorage.getItem(window.BMP_CONFIG.teacherSettingsKey) || "{}");
      saved.googleSheetsUrl = (url || "").trim();
      localStorage.setItem(window.BMP_CONFIG.teacherSettingsKey, JSON.stringify(saved));
      return true;
    } catch (_) {
      return false;
    }
  }

  function getTeacherPin() {
    return "bmp";
  }

  function isValidAppsScriptUrl(url) {
    return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(\?.*)?$/.test((url || "").trim());
  }

  function queuePending(payload) {
    try {
      const queue = JSON.parse(localStorage.getItem(window.BMP_CONFIG.historyQueueKey) || "[]");
      queue.push({ ...payload, queuedAt: new Date().toISOString() });
      localStorage.setItem(window.BMP_CONFIG.historyQueueKey, JSON.stringify(queue.slice(-20)));
    } catch (_) {}
  }

  async function submitResult(payload) {
    const url = getWebhookUrl();
    if (!url) {
      return {
        ok: false,
        reason: "NOT_CONFIGURED",
        message: "ยังไม่ได้ตั้งค่าลิงก์ Google Sheets (คุณครูตั้งค่าได้ที่ปุ่ม ⚙️ หน้าแรก หรือดาวน์โหลดรูปส่งครูได้)"
      };
    }
    if (!isValidAppsScriptUrl(url)) {
      return {
        ok: false,
        reason: "INVALID_URL",
        message: "รูปแบบ URL ของ Google Apps Script ไม่ถูกต้อง (ควรขึ้นต้นด้วย https://script.google.com/macros/s/.../exec)"
      };
    }

    try {
      // ส่งด้วย text/plain + no-cors เพื่อให้ทำงานได้กับทุกเบราว์เซอร์โดยไม่ติด CORS preflight
      await fetch(url, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });

      return {
        ok: true,
        message: "ส่งคะแนนเข้า Google Sheets ของครูเจษเรียบร้อยแล้ว!"
      };
    } catch (err) {
      queuePending(payload);
      return {
        ok: false,
        reason: "NETWORK_ERROR",
        message: "ไม่สามารถเชื่อมต่ออินเทอร์เน็ตได้ในขณะนี้ (เก็บข้อมูลไว้ในเครื่องแล้ว แนะนำให้บันทึกรูปบัตรคะแนนสำรอง)"
      };
    }
  }

  return {
    getWebhookUrl,
    saveWebhookUrl,
    isValidAppsScriptUrl,
    getTeacherPin,
    submitResult
  };
})();
