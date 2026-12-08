import { NextRequest, NextResponse } from "next/server";
import { getDb, syncOverdueStatuses } from "@/lib/db";
import { formatDateIN, formatINR, round2 } from "@/lib/gst-utils";

export const dynamic = "force-dynamic";

type SupportedLang =
  | "auto"
  | "en"
  | "hinglish"
  | "hi"
  | "gu"
  | "mr"
  | "ta"
  | "bn"
  | "te"
  | "kn"
  | "pa";

interface ChatAction {
  label: string;
  href: string;
}

function detectLanguage(text: string, preferred: string): SupportedLang {
  if (preferred && preferred !== "auto") return preferred as SupportedLang;

  // Unicode script detection for Indian languages
  if (/[\u0900-\u097F]/.test(text)) {
    // Devanagari: check common Marathi words vs Hindi
    if (/(आहे|किती|माझे|तुम्ही|पाहिजे|बिलं|थकीत|नफा)/.test(text)) return "mr";
    return "hi";
  }
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0980-\u09FF]/.test(text)) return "bn";
  if (/[\u0C00-\u0C7F]/.test(text)) return "te";
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn";
  if (/[\u0A00-\u0A7F]/.test(text)) return "pa";

  // Hinglish detection (Romanized Hindi words)
  const hinglishPattern =
    /\b(hai|hain|kya|kitna|kitni|kitne|kaise|kaun|kaunse|batao|bata|karo|kare|karein|banaye|banana|mera|meri|mere|aaj|mahine|mahina|paisa|paise|baaki|baki|munafa|nuksan|kharch|kharcha|matlab|chahiye|dikhao|samjhao|kahan|milega|hoga|ho|se|ko|ke|ki|ka|me|mein|aur|ya|sab|kuch|puch|puchna)\b/i;
  if (hinglishPattern.test(text)) return "hinglish";

  return "en";
}

function getBusinessSnapshot() {
  const db = getDb();
  syncOverdueStatuses();

  const now = new Date();
  const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const company = db
    .prepare("SELECT company_name, gstin, state, state_code, upi_id FROM company_settings WHERE id = 1")
    .get() as
    | { company_name: string; gstin: string; state: string; state_code: string; upi_id: string }
    | undefined;

  const inv = db
    .prepare(
      `SELECT
        COALESCE(SUM(grand_total), 0) as totalSales,
        COALESCE(SUM(amount_paid), 0) as amountReceived,
        COALESCE(SUM(balance_due), 0) as pendingBalance,
        COALESCE(SUM(taxable_total), 0) as taxableTotal,
        COALESCE(SUM(cgst_total), 0) as cgstTotal,
        COALESCE(SUM(sgst_total), 0) as sgstTotal,
        COALESCE(SUM(igst_total), 0) as igstTotal,
        COUNT(*) as count
      FROM documents WHERE doc_type = 'TAX_INVOICE'`
    )
    .get() as Record<string, number>;

  const cn = db
    .prepare(
      `SELECT
        COALESCE(SUM(grand_total), 0) as total,
        COALESCE(SUM(cgst_total), 0) as cgst,
        COALESCE(SUM(sgst_total), 0) as sgst,
        COALESCE(SUM(igst_total), 0) as igst,
        COUNT(*) as count
      FROM documents WHERE doc_type = 'CREDIT_NOTE'`
    )
    .get() as Record<string, number>;

  const exp = db
    .prepare(
      `SELECT
        COALESCE(SUM(amount), 0) as totalExpenses,
        COALESCE(SUM(gst_amount), 0) as gstInput,
        COALESCE(SUM(CASE WHEN substr(expense_date, 1, 7) = ? THEN amount ELSE 0 END), 0) as monthExpenses,
        COUNT(*) as count
      FROM expenses`
    )
    .get(currentYm) as Record<string, number>;

  const overdueList = db
    .prepare(
      `SELECT doc_number, client_name, due_date, balance_due
       FROM documents
       WHERE doc_type = 'TAX_INVOICE' AND payment_status = 'OVERDUE'
       ORDER BY due_date ASC`
    )
    .all() as { doc_number: string; client_name: string; due_date: string; balance_due: number }[];

  const pendingList = db
    .prepare(
      `SELECT doc_number, client_name, due_date, balance_due, payment_status
       FROM documents
       WHERE doc_type = 'TAX_INVOICE' AND balance_due > 0.01
       ORDER BY due_date ASC`
    )
    .all() as {
    doc_number: string;
    client_name: string;
    due_date: string;
    balance_due: number;
    payment_status: string;
  }[];

  const clientCount = (db.prepare("SELECT COUNT(*) as c FROM clients").get() as { c: number }).c;
  const itemCount = (db.prepare("SELECT COUNT(*) as c FROM items_master").get() as { c: number }).c;
  const qtCount = (
    db.prepare("SELECT COUNT(*) as c FROM documents WHERE doc_type = 'QUOTATION'").get() as {
      c: number;
    }
  ).c;
  const dcCount = (
    db.prepare("SELECT COUNT(*) as c FROM documents WHERE doc_type = 'DELIVERY_CHALLAN'").get() as {
      c: number;
    }
  ).c;
  const unmatchedBank = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM bank_transactions WHERE match_status = 'UNMATCHED' AND credit_amount > 0"
      )
      .get() as { c: number }
  ).c;

  const netCgst = round2(Math.max(0, inv.cgstTotal - cn.cgst));
  const netSgst = round2(Math.max(0, inv.sgstTotal - cn.sgst));
  const netIgst = round2(Math.max(0, inv.igstTotal - cn.igst));
  const netGst = round2(netCgst + netSgst + netIgst);
  const netProfit = round2(inv.totalSales - cn.total - exp.totalExpenses);

  return {
    company,
    totalSales: inv.totalSales,
    amountReceived: inv.amountReceived,
    pendingBalance: inv.pendingBalance,
    invoiceCount: inv.count,
    qtCount,
    dcCount,
    cnCount: cn.count,
    cnTotal: cn.total,
    totalExpenses: exp.totalExpenses,
    gstInputCredit: exp.gstInput,
    netProfit,
    netCgst,
    netSgst,
    netIgst,
    netGst,
    overdueList,
    pendingList,
    clientCount,
    itemCount,
    unmatchedBank,
  };
}

function localizedReply(
  lang: SupportedLang,
  topic:
    | "SALES_PROFIT"
    | "GST"
    | "OVERDUE_PENDING"
    | "EXPENSES"
    | "ITEMS"
    | "CREDIT_NOTE"
    | "BANK_RECON"
    | "BACKUP"
    | "INVOICE_HOWTO"
    | "GSTIN_RULES"
    | "PRINT_QR"
    | "GREETING"
    | "OVERVIEW",
  s: ReturnType<typeof getBusinessSnapshot>
): { reply: string; actions: ChatAction[] } {
  const overdueSummary =
    s.overdueList.length > 0
      ? s.overdueList
          .map((o) => `• ${o.doc_number} (${o.client_name}) — ${formatINR(o.balance_due)} (Due: ${formatDateIN(o.due_date)})`)
          .join("\n")
      : "None";

  const pendingSummary =
    s.pendingList.length > 0
      ? s.pendingList
          .map((p) => `• ${p.doc_number} (${p.client_name}) — ${formatINR(p.balance_due)} [${p.payment_status}]`)
          .join("\n")
      : "All invoices are paid!";

  const T = (map: Partial<Record<SupportedLang, string>> & { en: string }) =>
    map[lang] || map.en;

  switch (topic) {
    case "GREETING":
      return {
        reply: T({
          en: `Hello! I'm your **VyaparBooks AI Assistant**. You can ask me anything in **English, Hindi, Hinglish, Gujarati, Marathi, Tamil, Bengali, Telugu, Kannada, or Punjabi**!\n\nHere is a quick snapshot for **${s.company?.company_name || "your business"}**:\n• Total Sales: **${formatINR(s.totalSales)}**\n• Pending Due: **${formatINR(s.pendingBalance)}**\n• Net Profit: **${formatINR(s.netProfit)}**\n\nAsk me about your overdue bills, GST tax liability, expenses, or how to use any feature.`,
          hinglish: `Namaste! Main aapka **VyaparBooks AI Assistant** hoon. Aap mujhse **Hindi, Hinglish, English, Gujarati, Marathi, Tamil, Bengali** ya kisi bhi language mein sawaal pooch sakte hain!\n\n**${s.company?.company_name || "Aapke business"}** ka live snapshot:\n• Total Sales: **${formatINR(s.totalSales)}**\n• Baaki Lena (Pending): **${formatINR(s.pendingBalance)}**\n• Net Profit: **${formatINR(s.netProfit)}**\n\nAap overdue bills, GST kitna bharna hai, kharche, ya invoice/credit note banane ke baare mein pooch sakte hain.`,
          hi: `नमस्ते! मैं आपका **VyaparBooks AI Assistant** हूँ। आप मुझसे **हिंदी, हिंग्लिश, अंग्रेज़ी, गुजराती, मराठी, तमिल** या किसी भी भाषा में प्रश्न पूछ सकते हैं!\n\n**${s.company?.company_name || "आपके व्यवसाय"}** का ताज़ा विवरण:\n• कुल बिक्री (Total Sales): **${formatINR(s.totalSales)}**\n• बकाया राशि (Pending): **${formatINR(s.pendingBalance)}**\n• शुद्ध लाभ (Net Profit): **${formatINR(s.netProfit)}**`,
          gu: `નમસ્તે! હું તમારો **VyaparBooks AI Assistant** છું. તમે ગુજરાતી, હિન્દી, ઇંગ્લિશ કે કોઈપણ ભાષામાં પ્રશ્ન પૂછી શકો છો!\n\n• કુલ વેચાણ: **${formatINR(s.totalSales)}**\n• બાકી લેણું: **${formatINR(s.pendingBalance)}**\n• ચોખ્ખો નફો (Net Profit): **${formatINR(s.netProfit)}**`,
          mr: `नमस्कार! मी तुमचा **VyaparBooks AI Assistant** आहे. तुम्ही मराठी, हिंदी, इंग्रजी किंवा कोणत्याही भाषेत प्रश्न विचारू शकता!\n\n• एकूण विक्री: **${formatINR(s.totalSales)}**\n• थकीत रक्कम: **${formatINR(s.pendingBalance)}**\n• निव्वळ नफा: **${formatINR(s.netProfit)}**`,
          ta: `வணக்கம்! நான் உங்கள் **VyaparBooks AI Assistant**. தமிழ், ஆங்கிலம், இந்தி என எந்த மொழியிலும் கேள்வி கேட்கலாம்!\n\n• மொத்த விற்பனை: **${formatINR(s.totalSales)}**\n• நிலுவை தொகை: **${formatINR(s.pendingBalance)}**\n• நிகர லாபம்: **${formatINR(s.netProfit)}**`,
          bn: `নমস্কার! আমি আপনার **VyaparBooks AI Assistant**। বাংলা, ইংরেজি বা হিন্দি—যেকোনো ভাষায় প্রশ্ন করতে পারেন!\n\n• মোট বিক্রয়: **${formatINR(s.totalSales)}**\n• বকেয়া: **${formatINR(s.pendingBalance)}**\n• নিট লাভ: **${formatINR(s.netProfit)}**`,
          te: `నమస్కారం! నేను మీ **VyaparBooks AI Assistant**. తెలుగు, ఇంగ్లీష్ లేదా హిందీలో ఏదైనా ప్రశ్న అడగవచ్చు!\n\n• మొత్తం అమ్మకాలు: **${formatINR(s.totalSales)}**\n• బాకీ మొత్తం: **${formatINR(s.pendingBalance)}**\n• నికర లాభం: **${formatINR(s.netProfit)}**`,
          kn: `ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ **VyaparBooks AI Assistant**. ಕನ್ನಡ, ಇಂಗ್ಲಿಷ್ ಅಥವಾ ಹಿಂದಿಯಲ್ಲಿ ಯಾವುದೇ ಪ್ರಶ್ನೆ ಕೇಳಬಹುದು!\n\n• ಒಟ್ಟು ಮಾರಾಟ: **${formatINR(s.totalSales)}**\n• ಬಾಕಿ ಮೊತ್ತ: **${formatINR(s.pendingBalance)}**\n• ನಿವ್ವಳ ಲಾಭ: **${formatINR(s.netProfit)}**`,
          pa: `ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਮੈਂ ਤੁਹਾਡਾ **VyaparBooks AI Assistant** ਹਾਂ। ਤੁਸੀਂ ਪੰਜਾਬੀ, ਹਿੰਦੀ ਜਾਂ ਅੰਗਰੇਜ਼ੀ ਵਿੱਚ ਕੋਈ ਵੀ ਸਵਾਲ ਪੁੱਛ ਸਕਦੇ ਹੋ!\n\n• ਕੁੱਲ ਵਿਕਰੀ: **${formatINR(s.totalSales)}**\n• ਬਕਾਇਆ ਰਕਮ: **${formatINR(s.pendingBalance)}**\n• ਸ਼ੁੱਧ ਮੁਨਾਫ਼ਾ: **${formatINR(s.netProfit)}**`,
        }),
        actions: [
          { label: "New Tax Invoice", href: "/documents/new?type=TAX_INVOICE" },
          { label: "View All Bills", href: "/documents" },
        ],
      };

    case "SALES_PROFIT":
      return {
        reply: T({
          en: `Here is your **Sales & Profit Summary**:\n• Total Sales (${s.invoiceCount} Tax Invoices): **${formatINR(s.totalSales)}**\n• Amount Received: **${formatINR(s.amountReceived)}**\n• Pending Balance: **${formatINR(s.pendingBalance)}**\n• Credit Notes (Returns): **${formatINR(s.cnTotal)}**\n• Total Business Expenses: **${formatINR(s.totalExpenses)}**\n• **Net Profit:** **${formatINR(s.netProfit)}**`,
          hinglish: `Aapke business ka **Sales aur Profit Summary**:\n• Total Sales (${s.invoiceCount} Invoices): **${formatINR(s.totalSales)}**\n• Mila Hua Paisa (Received): **${formatINR(s.amountReceived)}**\n• Baaki Lena (Pending): **${formatINR(s.pendingBalance)}**\n• Credit Notes (Returns): **${formatINR(s.cnTotal)}**\n• Kul Kharche (Expenses): **${formatINR(s.totalExpenses)}**\n• **Net Profit (Munafa):** **${formatINR(s.netProfit)}**`,
          hi: `आपकी **बिक्री और लाभ (Sales & Profit)** की जानकारी:\n• कुल बिक्री (${s.invoiceCount} चालान): **${formatINR(s.totalSales)}**\n• प्राप्त राशि: **${formatINR(s.amountReceived)}**\n• बकाया राशि: **${formatINR(s.pendingBalance)}**\n• कुल खर्च: **${formatINR(s.totalExpenses)}**\n• **शुद्ध लाभ (Net Profit):** **${formatINR(s.netProfit)}**`,
          gu: `તમારો **વેચાણ અને નફાનો સારાંશ**:\n• કુલ વેચાણ: **${formatINR(s.totalSales)}**\n• મળેલ રકમ: **${formatINR(s.amountReceived)}**\n• બાકી રકમ: **${formatINR(s.pendingBalance)}**\n• કુલ ખર્ચ: **${formatINR(s.totalExpenses)}**\n• **ચોખ્ખો નફો:** **${formatINR(s.netProfit)}**`,
          mr: `तुमचा **विक्री आणि नफ्याचा सारांश**:\n• एकूण विक्री: **${formatINR(s.totalSales)}**\n• मिळालेली रक्कम: **${formatINR(s.amountReceived)}**\n• थकीत रक्कम: **${formatINR(s.pendingBalance)}**\n• एकूण खर्च: **${formatINR(s.totalExpenses)}**\n• **निव्वळ नफा:** **${formatINR(s.netProfit)}**`,
          ta: `உங்கள் **விற்பனை மற்றும் லாப சுருக்கம்**:\n• மொத்த விற்பனை: **${formatINR(s.totalSales)}**\n• பெற்ற தொகை: **${formatINR(s.amountReceived)}**\n• நிலுவை: **${formatINR(s.pendingBalance)}**\n• மொத்த செலவுகள்: **${formatINR(s.totalExpenses)}**\n• **நிகர லாபம்:** **${formatINR(s.netProfit)}**`,
          bn: `আপনার **বিক্রয় ও লাভের সারসংক্ষেপ**:\n• মোট বিক্রয়: **${formatINR(s.totalSales)}**\n• প্রাপ্ত অর্থ: **${formatINR(s.amountReceived)}**\n• বকেয়া: **${formatINR(s.pendingBalance)}**\n• মোট খরচ: **${formatINR(s.totalExpenses)}**\n• **নিট লাভ:** **${formatINR(s.netProfit)}**`,
        }),
        actions: [
          { label: "Manage Expenses", href: "/expenses" },
          { label: "Export Excel Report", href: "/reports-backup" },
        ],
      };

    case "GST":
      return {
        reply: T({
          en: `Your **Output GST Liability** (after adjusting Credit Notes):\n• **CGST:** ${formatINR(s.netCgst)}\n• **SGST:** ${formatINR(s.netSgst)}\n• **IGST:** ${formatINR(s.netIgst)}\n• **Total Output GST Payable:** **${formatINR(s.netGst)}**\n\nPlus you have **${formatINR(s.gstInputCredit)}** recorded as GST Input Credit (ITC) in Expenses.\n\n*Rule:* Same-state billing (${s.company?.state || "Home State"}) uses **CGST + SGST**; other states use **IGST** automatically.`,
          hinglish: `Aapka **GST Tax Summary** (Credit Notes adjust karne ke baad):\n• **CGST:** ${formatINR(s.netCgst)}\n• **SGST:** ${formatINR(s.netSgst)}\n• **IGST:** ${formatINR(s.netIgst)}\n• **Total Output GST:** **${formatINR(s.netGst)}**\n\nSaath hi aapke Expenses me **${formatINR(s.gstInputCredit)}** ka GST Input Tax Credit (ITC) darj hai.\n\n*Niyam:* Apne state (${s.company?.state || "Home State"}) me **CGST + SGST** lagta hai, aur doosre state me **IGST** automatically calculate hota hai.`,
          hi: `आपका **GST कर विवरण**:\n• **CGST:** ${formatINR(s.netCgst)}\n• **SGST:** ${formatINR(s.netSgst)}\n• **IGST:** ${formatINR(s.netIgst)}\n• **कुल देय GST:** **${formatINR(s.netGst)}**\n\nखर्चों में **${formatINR(s.gstInputCredit)}** का Input Tax Credit (ITC) उपलब्ध है।`,
          gu: `તમારી **GST જવાબદારીની વિગત**:\n• **CGST:** ${formatINR(s.netCgst)}\n• **SGST:** ${formatINR(s.netSgst)}\n• **IGST:** ${formatINR(s.netIgst)}\n• **કુਲ GST:** **${formatINR(s.netGst)}**`,
          mr: `तुमचा **GST कर तपशील**:\n• **CGST:** ${formatINR(s.netCgst)}\n• **SGST:** ${formatINR(s.netSgst)}\n• **IGST:** ${formatINR(s.netIgst)}\n• **एकूण GST:** **${formatINR(s.netGst)}**`,
        }),
        actions: [
          { label: "Download GST Excel", href: "/reports-backup" },
          { label: "Check Expenses ITC", href: "/expenses" },
        ],
      };

    case "OVERDUE_PENDING":
      return {
        reply: T({
          en: `You currently have **${formatINR(s.pendingBalance)}** pending across **${s.pendingList.length}** invoice(s), including **${s.overdueList.length}** overdue:\n\n${pendingSummary}\n\n*Tip:* Click **Follow up →** on the Dashboard Overdue card or the WhatsApp icon on any invoice row to send a pre-filled payment reminder with your UPI ID!`,
          hinglish: `Abhi aapke **${s.pendingList.length} invoices** par kul **${formatINR(s.pendingBalance)}** baaki hai (jisme **${s.overdueList.length} overdue** hain):\n\n${pendingSummary}\n\n*Tip:* Dashboard par **Follow up →** ya kisi bhi invoice ke WhatsApp icon par click karke aap 1-click mein WhatsApp reminder bhej sakte hain!`,
          hi: `आपके **${s.pendingList.length} चालानों** पर कुल **${formatINR(s.pendingBalance)}** बकाया है (जिनमें **${s.overdueList.length} ओवरड्यू** हैं):\n\n${overdueSummary === "None" ? pendingSummary : overdueSummary}\n\nआप डैशबोर्ड पर **Follow up →** दबाकर सीधे WhatsApp रिमाइंडर भेज सकते हैं।`,
          gu: `તમારા **${s.pendingList.length} બિલ** પર કુલ **${formatINR(s.pendingBalance)}** બાકી છે:\n\n${pendingSummary}`,
          mr: `तुमच्या **${s.pendingList.length} बिलांवर** एकूण **${formatINR(s.pendingBalance)}** थकीत आहे:\n\n${pendingSummary}`,
        }),
        actions: [
          { label: "View Pending Bills", href: "/documents?type=TAX_INVOICE" },
          { label: "Bank Reconciliation", href: "/reconciliation" },
        ],
      };

    case "EXPENSES":
      return {
        reply: T({
          en: `Your total recorded business expenses are **${formatINR(s.totalExpenses)}** (including **${formatINR(s.gstInputCredit)}** GST ITC). This reduces your Net Profit to **${formatINR(s.netProfit)}**.\n\nGo to **Expenses** in the sidebar to log Rent, Transport, Purchases, Salaries, or Office bills.`,
          hinglish: `Aapke kul recorded business kharche **${formatINR(s.totalExpenses)}** hain (jisme **${formatINR(s.gstInputCredit)}** GST Input Credit shamil hai). Isse aapka Net Profit **${formatINR(s.netProfit)}** banta hai.\n\nNaya kharcha (Rent, Transport, Purchase, Office) add karne ke liye sidebar me **Expenses** par jayein.`,
          hi: `आपके कुल दर्ज व्यापारिक खर्च **${formatINR(s.totalExpenses)}** हैं (GST ITC: **${formatINR(s.gstInputCredit)}**)।\nनया खर्च जोड़ने के लिए **Expenses** पेज खोलें।`,
        }),
        actions: [{ label: "Open Expenses", href: "/expenses" }],
      };

    case "ITEMS":
      return {
        reply: T({
          en: `You have **${s.itemCount}** products/services saved in **Items & Inventory**. When creating any Tax Invoice, Quotation, or Challan, use the **"Auto-fill from Saved Items"** dropdown inside any row to instantly populate HSN/SAC, Unit, Rate, and GST%.`,
          hinglish: `Aapke **Items & Inventory** me abhi **${s.itemCount} items** saved hain. Jab bhi aap naya Invoice, Quotation ya Challan banayenge, har row me **"Auto-fill from Saved Items"** dropdown milega — select karte hi HSN, Rate aur GST% apne aap bhar jayega!`,
          hi: `आपके **Items & Inventory** में **${s.itemCount} उत्पाद/सेवाएं** सुरक्षित हैं। बिल बनाते समय ड्रॉपडाउन से चुनते ही HSN, रेट और GST% स्वतः भर जाते हैं।`,
        }),
        actions: [{ label: "Open Items & Inventory", href: "/items" }],
      };

    case "CREDIT_NOTE":
      return {
        reply: T({
          en: `To issue a **Credit Note (Sales Return)**:\n1. Open any existing **Tax Invoice** (or go to **All Bills**).\n2. Click **"Issue Credit Note"** — it copies all client details, items, and GST breakup automatically.\n3. Adjust returned quantities if needed and Save. Credit Notes automatically adjust your Output GST!`,
          hinglish: `**Credit Note (Sales Return)** banane ka aasaan tarika:\n1. Koi bhi **Tax Invoice** kholein (ya **All Bills** par jayein).\n2. **"Issue Credit Note"** button dabaye — client details, items aur GST sab copy ho jayega.\n3. Return quantity edit karke Save karein. Aapka Output GST automatically adjust ho jayega!`,
          hi: `**Credit Note (Sales Return)** जारी करने के लिए किसी भी **Tax Invoice** को खोलें और **"Issue Credit Note"** पर क्लिक करें। सभी आइटम और GST विवरण स्वतः कॉपी हो जाएंगे।`,
        }),
        actions: [
          { label: "View Credit Notes", href: "/documents?type=CREDIT_NOTE" },
          { label: "New Credit Note", href: "/documents/new?type=CREDIT_NOTE" },
        ],
      };

    case "BANK_RECON":
      return {
        reply: T({
          en: `You currently have **${s.unmatchedBank}** unmatched bank credit transaction(s).\n\nGo to **Bank Reconciliation**, upload your bank statement (`.trim() + " `.csv` or `.xlsx` " + `), and the system will automatically suggest matching pending invoices for 1-click settlement!`,
          hinglish: `Abhi **${s.unmatchedBank}** unmatched bank transaction(s) hain.\n\n**Bank Reconciliation** page par apni bank statement (\`.csv\` ya \`.xlsx\`) upload karein — software apne aap pending invoices se match suggest karega aur 1-click me payment mark ho jayegi!`,
          hi: `अभी **${s.unmatchedBank}** बैंक लेनदेन मिलान के लिए बाकी हैं। **Bank Reconciliation** पेज पर जाकर `.trim() + "`.csv` या `.xlsx` " + `स्टेटमेंट अपलोड करें।`,
        }),
        actions: [{ label: "Open Bank Reconciliation", href: "/reconciliation" }],
      };

    case "BACKUP":
      return {
        reply: T({
          en: `You can download a **100% Full Backup** (.json file) of all Clients, Invoices, Quotations, Challans, Credit Notes, Items, Expenses, Payments, and Settings from **Reports & Backup** — and restore it anytime on any PC!`,
          hinglish: `Aap **Reports & Backup** page par jaakar **Download Full Backup (.json)** button se apna 100% data (Clients, Invoices, Items, Expenses, Settings) download kar sakte hain, aur Google Drive ya pendrive me save rakh sakte hain. Naye PC par **Restore Backup** se 100% data wapas aa jayega!`,
          hi: `**Reports & Backup** पेज से आप पूरा डेटा (.json बैकअप) डाउनलोड कर सकते हैं और किसी भी कंप्यूटर पर **Restore Backup** से 100% डेटा वापस ला सकते हैं।`,
        }),
        actions: [{ label: "Open Reports & Backup", href: "/reports-backup" }],
      };

    case "PRINT_QR":
      return {
        reply: T({
          en: `Every document has **Tally Print** with two layouts: **Vertical (A4 Portrait)** and **Horizontal (A4 Landscape)**.\n\nYour current Company UPI ID is **${s.company?.upi_id || "Not configured yet"}**. When set in **Company Settings**, a dynamic **UPI QR Code** with the exact pending balance renders automatically on all printed invoices, along with E-Way Bill & Vehicle No.!`,
          hinglish: `Har bill par **Tally Print** button hai jisme **Vertical (A4 Portrait)** aur **Horizontal (A4 Landscape)** dono format milte hain.\n\nAapka UPI ID: **${s.company?.upi_id || "Set nahi hai"}** — Print par dynamic **UPI QR Code** (exact due amount ke saath), E-Way Bill No. aur Vehicle No. sab print hota hai!`,
          hi: `हर चालान के **Tally Print** में Vertical और Horizontal दोनों A4 लेआउट उपलब्ध हैं, जिनमें कंपनी लोगो, बैंक विवरण और **Dynamic UPI QR Code** अपने आप छपता है।`,
        }),
        actions: [
          { label: "Company Settings (UPI/Logo)", href: "/settings" },
          { label: "View Invoices", href: "/documents?type=TAX_INVOICE" },
        ],
      };

    case "INVOICE_HOWTO":
    case "GSTIN_RULES":
      return {
        reply: T({
          en: `**Fast GST Billing Guide:**\n1. Click **+ New Tax Invoice**.\n2. Select a saved client or switch to **New Client + GSTIN Autofill** and enter any 15-digit GSTIN (e.g. \`24AAACS4421E1Z7\`) — Legal Name, Address & State auto-fill!\n3. Pick saved items from the dropdown or press **Tab / Enter** across rows.\n4. Intra-state (${s.company?.state || "Home State"}) applies **CGST + SGST**; other states apply **IGST**.`,
          hinglish: `**Bill Banane ka Fast Tarika:**\n1. **+ New Tax Invoice** click karein.\n2. Purana client select karein ya **New Client + GSTIN Autofill** me 15-digit GSTIN daalein — naam, address aur state apne aap bhar jayega!\n3. Saved Items dropdown se item chunein aur **Tab / Enter** se fast entry karein.\n4. Same state me **CGST + SGST** aur doosre state me **IGST** apne aap lagega.`,
          hi: `**नया चालान बनाने के लिए:**\n1. **+ New Tax Invoice** पर क्लिक करें।\n2. ग्राहक चुनें या 15-अंकीय GSTIN डालकर स्वतः जानकारी भरें।\n3. आइटम चुनें और **Save** करें।`,
        }),
        actions: [
          { label: "Create Tax Invoice", href: "/documents/new?type=TAX_INVOICE" },
          { label: "Manage Clients", href: "/clients" },
        ],
      };

    default:
      return {
        reply: T({
          en: `Here is your complete **VyaparBooks GST Overview**:\n• **Sales:** ${formatINR(s.totalSales)} (${s.invoiceCount} Invoices) | **Received:** ${formatINR(s.amountReceived)}\n• **Pending:** ${formatINR(s.pendingBalance)} (${s.overdueList.length} Overdue)\n• **Output GST Payable:** ${formatINR(s.netGst)} (CGST ${formatINR(s.netCgst)}, SGST ${formatINR(s.netSgst)}, IGST ${formatINR(s.netIgst)})\n• **Expenses:** ${formatINR(s.totalExpenses)} | **Net Profit:** ${formatINR(s.netProfit)}\n• **Clients:** ${s.clientCount} | **Saved Items:** ${s.itemCount} | **Quotations:** ${s.qtCount} | **Challans:** ${s.dcCount}\n\nAsk me anything specific (e.g., *"Which invoices are overdue?"*, *"What is my GST?"*, *"How to do bank reconciliation?"*) in any language!`,
          hinglish: `Aapke **VyaparBooks GST** ka poora haal:\n• **Total Sales:** ${formatINR(s.totalSales)} (${s.invoiceCount} Invoices) | **Received:** ${formatINR(s.amountReceived)}\n• **Baaki Lena (Pending):** ${formatINR(s.pendingBalance)} (${s.overdueList.length} Overdue)\n• **GST Payable:** ${formatINR(s.netGst)} (CGST ${formatINR(s.netCgst)}, SGST ${formatINR(s.netSgst)}, IGST ${formatINR(s.netIgst)})\n• **Kharche (Expenses):** ${formatINR(s.totalExpenses)} | **Net Profit:** ${formatINR(s.netProfit)}\n• **Clients:** ${s.clientCount} | **Items:** ${s.itemCount} | **Quotations:** ${s.qtCount} | **Challans:** ${s.dcCount}\n\nAap koi bhi sawaal kisi bhi language me pooch sakte hain!`,
          hi: `आपके **VyaparBooks GST** का पूरा विवरण:\n• **कुल बिक्री:** ${formatINR(s.totalSales)} | **प्राप्त:** ${formatINR(s.amountReceived)}\n• **बकाया:** ${formatINR(s.pendingBalance)} (${s.overdueList.length} ओवरड्यू)\n• **देय GST:** ${formatINR(s.netGst)}\n• **कुल खर्च:** ${formatINR(s.totalExpenses)} | **शुद्ध लाभ:** ${formatINR(s.netProfit)}\n\nआप कोई भी सवाल पूछ सकते हैं!`,
          gu: `તમારો સંપૂર્ણ **VyaparBooks GST સારાંશ**:\n• **કુલ વેચાણ:** ${formatINR(s.totalSales)} | **બાકી:** ${formatINR(s.pendingBalance)}\n• **કુલ GST:** ${formatINR(s.netGst)} | **ચોખ્ખો નફો:** ${formatINR(s.netProfit)}`,
          mr: `तुमचा संपूर्ण **VyaparBooks GST सारांश**:\n• **एकूण विक्री:** ${formatINR(s.totalSales)} | **थकीत:** ${formatINR(s.pendingBalance)}\n• **एकूण GST:** ${formatINR(s.netGst)} | **निव्वळ नफा:** ${formatINR(s.netProfit)}`,
        }),
        actions: [
          { label: "New Tax Invoice", href: "/documents/new?type=TAX_INVOICE" },
          { label: "Reports & Backup", href: "/reports-backup" },
        ],
      };
  }
}

function classifyTopic(message: string) {
  const m = message.toLowerCase();
  if (/^(hi|hello|hey|namaste|namaskar|hii|hola|vanakkam|kem cho)\b/.test(m.trim())) {
    return "GREETING" as const;
  }
  if (/(overdue|pending|due|unpaid|baaki|baki|thakit|receivable|reminder|whatsapp|follow)/.test(m)) {
    return "OVERDUE_PENDING" as const;
  }
  if (/(gst|cgst|sgst|igst|tax|itc|hsn|sac)/.test(m) && !/(gstin|autofill|how|kaise)/.test(m)) {
    return "GST" as const;
  }
  if (/(credit note|sales return|return bill|cn-|refund)/.test(m)) {
    return "CREDIT_NOTE" as const;
  }
  if (/(expense|kharch|kharcha|rent|transport|salary|cost|spend)/.test(m)) {
    return "EXPENSES" as const;
  }
  if (/(profit|munafa|income|earning|sales|revenue|bikri|total|nuksan|nafo|nafa)/.test(m)) {
    return "SALES_PROFIT" as const;
  }
  if (/(bank|reconcil|statement|csv|xlsx|utr|match)/.test(m)) {
    return "BANK_RECON" as const;
  }
  if (/(backup|restore|recover|export|excel|download|drive)/.test(m)) {
    return "BACKUP" as const;
  }
  if (/(print|pdf|tally|qr|upi|eway|e-way|vehicle|landscape|portrait)/.test(m)) {
    return "PRINT_QR" as const;
  }
  if (/(item|product|inventory|stock|catalog)/.test(m)) {
    return "ITEMS" as const;
  }
  if (/(gstin|autofill|new invoice|create invoice|kaise banaye|how to|banaye|bill)/.test(m)) {
    return "INVOICE_HOWTO" as const;
  }
  return "OVERVIEW" as const;
}

async function tryExternalLLM(
  message: string,
  lang: SupportedLang,
  snapshot: ReturnType<typeof getBusinessSnapshot>
): Promise<string | null> {
  const geminiKey = process.env.GEMINI_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;
  if (!geminiKey && !openAiKey) return null;

  const langInstruction =
    lang === "auto"
      ? "Reply in the EXACT same language and script as the user's message (supports English, Hindi, Hinglish, Gujarati, Marathi, Tamil, Telugu, Kannada, Bengali, Punjabi, or any language)."
      : `Reply strictly in ${lang === "hinglish" ? "Hinglish (Hindi written in English script)" : lang}.`;

  const systemPrompt = `You are VyaparBooks GST AI Assistant for ${snapshot.company?.company_name || "the business"} (GSTIN: ${snapshot.company?.gstin || "N/A"}, State: ${snapshot.company?.state || "N/A"}).
${langInstruction}
Live SQLite Business Snapshot (use these exact INR figures):
- Total Sales: ${formatINR(snapshot.totalSales)} across ${snapshot.invoiceCount} Tax Invoices
- Amount Received: ${formatINR(snapshot.amountReceived)}
- Pending Balance: ${formatINR(snapshot.pendingBalance)}
- Overdue Invoices (${snapshot.overdueList.length}): ${snapshot.overdueList.map((o) => `${o.doc_number} (${o.client_name}: ${formatINR(o.balance_due)})`).join("; ") || "None"}
- Credit Notes: ${snapshot.cnCount} (${formatINR(snapshot.cnTotal)})
- Business Expenses: ${formatINR(snapshot.totalExpenses)} (GST ITC: ${formatINR(snapshot.gstInputCredit)})
- Net Profit: ${formatINR(snapshot.netProfit)}
- Net Output GST Payable: ${formatINR(snapshot.netGst)} (CGST: ${formatINR(snapshot.netCgst)}, SGST: ${formatINR(snapshot.netSgst)}, IGST: ${formatINR(snapshot.netIgst)})
- Saved Clients: ${snapshot.clientCount}, Saved Items: ${snapshot.itemCount}, Unmatched Bank Credits: ${snapshot.unmatchedBank}
Keep answers concise, friendly, accurate, and formatted cleanly in Markdown.`;

  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: message }] }],
          }),
        }
      );
      if (res.ok) {
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text;
      }
    } catch {}
  }

  if (openAiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: message },
          ],
          temperature: 0.4,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json?.choices?.[0]?.message?.content;
        if (text) return text;
      }
    } catch {}
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = String(body.message || "").trim();
    const preferredLanguage = String(body.language || "auto").trim();

    if (!message) {
      return NextResponse.json(
        { error: "Please enter a question" },
        { status: 400 }
      );
    }

    const detectedLang = detectLanguage(message, preferredLanguage);
    const snapshot = getBusinessSnapshot();
    const topic = classifyTopic(message);
    const localResult = localizedReply(detectedLang, topic, snapshot);

    const externalReply = await tryExternalLLM(
      message,
      preferredLanguage === "auto" ? "auto" : detectedLang,
      snapshot
    );

    return NextResponse.json({
      reply: externalReply || localResult.reply,
      detectedLanguage: detectedLang,
      actions: localResult.actions,
      source: externalReply ? "live_llm" : "builtin_assistant",
    });
  } catch (err) {
    console.error("AI chat error:", err);
    return NextResponse.json(
      { error: "Failed to process AI request" },
      { status: 500 }
    );
  }
}
