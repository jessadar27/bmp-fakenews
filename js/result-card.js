/**
 * สร้างภาพบัตรสรุปผลคะแนน (PNG 1080×1350) ด้วย HTML5 Canvas โดยไม่ต้องใช้ไลบรารีภายนอก
 * ปลอดภัย 100% ไม่ติดปัญหา CORS และส่งใน LINE / Google Classroom ได้สวยคมชัด
 */
window.BMPResultCard = (function () {
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = String(text || "").split(" ");
    let line = "";
    let cy = y;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + " " + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && i > 0) {
        ctx.fillText(line, x, cy);
        line = words[i];
        cy += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, cy);
    return cy;
  }

  function download(result) {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // Background gradient (BMP Deep Navy)
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#0b1739");
    bg.addColorStop(0.55, "#142a63");
    bg.addColorStop(1, "#0d1f4f");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle decorative border
    ctx.strokeStyle = "rgba(218, 179, 92, 0.55)";
    ctx.lineWidth = 5;
    roundRect(ctx, 36, 36, W - 72, H - 72, 34);
    ctx.stroke();

    // Inner soft glow circles
    const glow = ctx.createRadialGradient(W * 0.5, 220, 40, W * 0.5, 220, 420);
    glow.addColorStop(0, "rgba(56, 189, 248, 0.22)");
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 680);

    // Header school badge
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    roundRect(ctx, 220, 78, W - 440, 56, 28);
    ctx.fill();
    ctx.fillStyle = "#f4d27a";
    ctx.font = '700 26px "Noto Sans Thai", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("โรงเรียนเบญจมเทพอุทิศจังหวัดเพชรบุรี (BMP)", W / 2, 116);

    // Title
    ctx.fillStyle = "#ffffff";
    ctx.font = '800 56px "Noto Sans Thai", sans-serif';
    ctx.fillText("บัตรสรุปผลนักสืบข่าวปลอม", W / 2, 205);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = '600 28px "Noto Sans Thai", sans-serif';
    ctx.fillText(result.modeLabel || "ครบ 3 แผนการเรียนรู้ (ม.3)", W / 2, 255);

    // Cream main card
    ctx.fillStyle = "#f8f4ea";
    roundRect(ctx, 84, 296, W - 168, 860, 32);
    ctx.fill();

    // Rank badge
    ctx.font = '700 76px "Noto Sans Thai", sans-serif';
    ctx.fillText(result.rankBadge || "🏆", W / 2, 400);

    // Stars
    const starText = [1, 2, 3].map((i) => (i <= result.stars ? "★" : "☆")).join("  ");
    ctx.fillStyle = "#d99b1e";
    ctx.font = '800 54px sans-serif';
    ctx.fillText(starText, W / 2, 466);

    ctx.fillStyle = "#10204f";
    ctx.font = '800 42px "Noto Sans Thai", sans-serif';
    ctx.fillText(result.rankTitle || "นักสืบข่าว", W / 2, 526);

    // Student info strip
    ctx.fillStyle = "#e8eef9";
    roundRect(ctx, 134, 560, W - 268, 126, 22);
    ctx.fill();
    ctx.fillStyle = "#1e293b";
    ctx.textAlign = "left";
    ctx.font = '700 30px "Noto Sans Thai", sans-serif';
    ctx.fillText("ชื่อ: " + (result.studentName || "-"), 172, 612);
    ctx.font = '600 26px "Noto Sans Thai", sans-serif';
    ctx.fillStyle = "#334155";
    ctx.fillText(
      "ชั้น: " + (result.classroom || "-") + "     เลขที่: " + (result.studentNo || "-"),
      172,
      658
    );

    // 3 Metric boxes
    const metrics = [
      { label: "คะแนนรวม", value: String(result.score), color: "#0f766e" },
      { label: "ความน่าเชื่อถือ", value: result.trust + "/100", color: "#1d4ed8" },
      { label: "ความแม่นยำ", value: result.accuracyPct + "%", color: "#b45309" }
    ];
    metrics.forEach((m, idx) => {
      const mx = 134 + idx * 276;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      roundRect(ctx, mx, 718, 256, 132, 20);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = m.color;
      ctx.font = '800 44px "Noto Sans Thai", sans-serif';
      ctx.fillText(m.value, mx + 128, 782);
      ctx.fillStyle = "#64748b";
      ctx.font = '600 22px "Noto Sans Thai", sans-serif';
      ctx.fillText(m.label, mx + 128, 824);
    });

    // Topic breakdown
    ctx.textAlign = "left";
    ctx.fillStyle = "#10204f";
    ctx.font = '700 28px "Noto Sans Thai", sans-serif';
    ctx.fillText("สรุปผลการเรียนรู้รายแผน", 142, 902);

    const rows = [
      { label: "แผน 1 · ข่าวด่วน & Clickbait", value: result.topicScores?.plan1 || "-" },
      { label: "แผน 2 · AI / ข่าวลือ / Cyberbullying", value: result.topicScores?.plan2 || "-" },
      { label: "แผน 3 · สุขภาพ / ลิงก์ / พ.ร.บ.คอมฯ", value: result.topicScores?.plan3 || "-" }
    ];
    rows.forEach((r, idx) => {
      const ry = 946 + idx * 54;
      ctx.fillStyle = idx % 2 === 0 ? "rgba(16,32,79,0.05)" : "transparent";
      roundRect(ctx, 134, ry - 32, W - 268, 46, 12);
      ctx.fill();
      ctx.fillStyle = "#334155";
      ctx.font = '600 24px "Noto Sans Thai", sans-serif';
      ctx.fillText(r.label, 156, ry);
      ctx.textAlign = "right";
      ctx.fillStyle = "#0f766e";
      ctx.font = '700 24px "Noto Sans Thai", sans-serif';
      ctx.fillText(r.value, W - 156, ry);
      ctx.textAlign = "left";
    });

    // Footer timestamp & teacher note
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748b";
    ctx.font = '600 22px "Noto Sans Thai", sans-serif';
    const ts = new Date().toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
    ctx.fillText("แชร์ข่าวปลอม " + result.fakeShares + " ครั้ง · ตรวจเช็กถูกจุด " + result.usefulChecks + " ครั้ง · " + ts, W / 2, 1130);

    // Bottom signature
    ctx.fillStyle = "#f4d27a";
    ctx.font = '700 24px "Noto Sans Thai", sans-serif';
    ctx.fillText("วิชาวิทยาการคำนวณ ม.3 (ว 4.2 ม.3/3, ม.3/4) · ห้องเรียนครูเจษ BMP", W / 2, 1222);
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.font = '500 20px "Noto Sans Thai", sans-serif';
    ctx.fillText("รหัสรอบเล่น: " + (result.sessionId || "-"), W / 2, 1262);

    const link = document.createElement("a");
    const safeName = (result.studentName || "student").replace(/[^\u0E00-\u0E7Fa-zA-Z0-9_-]/g, "_");
    link.download = `BMP-FakeNews-${safeName}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  return { download };
})();
