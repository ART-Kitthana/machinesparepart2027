import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { formatCurrency, formatDate, formatDateTime, formatQty } from './formatters';
import { StockIssueRecord, SystemSettingsRecord } from '../types/inventory';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getStatusInfo(status: StockIssueRecord['status']): {
  label: string;
  bg: string;
  color: string;
  border: string;
} {
  if (status === 'pending_approval') {
    return {
      label: 'รออนุมัติ (Pending Approval)',
      bg: '#FBF1DF',
      color: '#8A5A19',
      border: '#E5CE9A',
    };
  }
  if (status === 'rejected') {
    return {
      label: 'ไม่อนุมัติ (Rejected)',
      bg: '#F7E4E9',
      color: '#943B52',
      border: '#E4BAC5',
    };
  }
  return {
    label: 'อนุมัติแล้ว / ตัดสต๊อกแล้ว (Approved)',
    bg: '#DDEFE8',
    color: '#1F6B52',
    border: '#B4DAC9',
  };
}

export async function downloadIssuePdf(
  issue: StockIssueRecord,
  settings: SystemSettingsRecord
): Promise<void> {
  if (typeof document === 'undefined') return;

  const statusInfo = getStatusInfo(issue.status);
  const issueDateStr = formatDate(issue.issueDate, settings.dateCalendar);
  const updatedAtStr = formatDateTime(issue.updatedAt, settings.dateCalendar);
  const generatedAtStr = formatDateTime(new Date().toISOString(), settings.dateCalendar);

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.style.width = '794px';
  container.style.background = '#FFFFFF';
  container.style.color = '#1E2030';
  container.style.fontFamily = '"IBM Plex Sans Thai", "Plus Jakarta Sans", system-ui, sans-serif';
  container.style.padding = '36px 40px';
  container.style.boxSizing = 'border-box';
  container.style.zIndex = '-1';

  const rowsHtml = issue.items
    .map(
      (it, idx) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #E8E5F1;text-align:center;color:#666980;font-size:12px;">${idx + 1}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E8E5F1;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:600;color:#5B468A;white-space:nowrap;">${escapeHtml(it.partCode)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E8E5F1;font-size:12px;color:#1E2030;">${escapeHtml(it.partName)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E8E5F1;text-align:right;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:600;white-space:nowrap;">${escapeHtml(formatQty(it.qty))}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E8E5F1;text-align:center;font-size:12px;color:#666980;">${escapeHtml(it.unit)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E8E5F1;text-align:right;font-family:'JetBrains Mono',monospace;font-size:12px;color:#666980;white-space:nowrap;">${escapeHtml(formatCurrency(it.unitPrice))}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E8E5F1;text-align:right;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:600;color:#1E2030;white-space:nowrap;">${escapeHtml(formatCurrency(it.totalPrice))}</td>
      </tr>
    `
    )
    .join('');

  container.innerHTML = `
    <div style="border:1px solid #D9D4E8;border-radius:14px;padding:24px 26px;background:#FFFFFF;">
      <!-- Document Header -->
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:16px;border-bottom:2px solid #E8E5F1;">
        <div>
          <div style="font-size:11px;font-weight:600;color:#5B468A;letter-spacing:0.04em;text-transform:uppercase;">
            ${escapeHtml(settings.companyName)} · Plant ${escapeHtml(settings.plantCode)}
          </div>
          <h1 style="margin:4px 0 2px;font-size:20px;font-weight:700;color:#1E2030;">
            ใบเบิกอะไหล่เครื่องจักร (Spare Parts Issue Slip)
          </h1>
          <div style="font-size:12px;color:#666980;">
            เอกสารบันทึกการเบิกจ่ายอะไหล่คลังสินค้า SpareCore ERP
          </div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div style="font-family:'JetBrains Mono',monospace;font-size:15px;font-weight:700;color:#2B5B84;">
            ${escapeHtml(issue.docNo)}
          </div>
          <div style="margin-top:6px;display:inline-block;padding:4px 10px;border-radius:8px;font-size:11px;font-weight:600;background:${statusInfo.bg};color:${statusInfo.color};border:1px solid ${statusInfo.border};">
            ${escapeHtml(statusInfo.label)}
          </div>
        </div>
      </div>

      <!-- Metadata Grid -->
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:16px;padding:14px 16px;background:#F8F7FC;border:1px solid #E8E5F1;border-radius:10px;font-size:12px;">
        <div>
          <div style="color:#666980;font-size:11px;">วันที่เบิก (Issue Date)</div>
          <div style="font-weight:600;color:#1E2030;margin-top:2px;">${escapeHtml(issueDateStr)}</div>
        </div>
        <div>
          <div style="color:#666980;font-size:11px;">คลัง / ตำแหน่งจัดเก็บ</div>
          <div style="font-family:'JetBrains Mono',monospace;font-weight:600;color:#1E2030;margin-top:2px;">
            ${escapeHtml(issue.warehouseCode)} / ${escapeHtml(issue.locationCode)}
          </div>
        </div>
        <div>
          <div style="color:#666980;font-size:11px;">งวดบัญชี (Period)</div>
          <div style="font-family:'JetBrains Mono',monospace;font-weight:600;color:#1E2030;margin-top:2px;">
            ${escapeHtml(issue.periodKey)}
          </div>
        </div>
        <div>
          <div style="color:#666980;font-size:11px;">ผู้ขอเบิก (Requester)</div>
          <div style="font-weight:600;color:#1E2030;margin-top:2px;">${escapeHtml(issue.requesterName)}</div>
        </div>
        <div>
          <div style="color:#666980;font-size:11px;">แผนก (Department)</div>
          <div style="font-weight:600;color:#1E2030;margin-top:2px;">${escapeHtml(issue.department)}</div>
        </div>
        <div>
          <div style="color:#666980;font-size:11px;">เครื่องจักรที่นำไปใช้</div>
          <div style="font-weight:600;color:#1E2030;margin-top:2px;">${escapeHtml(issue.machineName)}</div>
        </div>
        <div style="grid-column:span 3;">
          <div style="color:#666980;font-size:11px;">เหตุผลการเบิก / ใบแจ้งซ่อม (Work Order / Reason)</div>
          <div style="font-weight:500;color:#1E2030;margin-top:2px;">${escapeHtml(issue.reason || '-')}</div>
        </div>
        ${
          issue.rejectReason
            ? `<div style="grid-column:span 3;color:#943B52;">
                <div style="font-size:11px;">เหตุผลที่ไม่อนุมัติ</div>
                <div style="font-weight:600;margin-top:2px;">${escapeHtml(issue.rejectReason)}</div>
              </div>`
            : ''
        }
      </div>

      <!-- Items Table -->
      <div style="margin-top:18px;">
        <div style="font-size:12px;font-weight:700;color:#333547;margin-bottom:8px;">
          รายการอะไหล่ที่เบิกจ่าย (${issue.items.length} รายการ)
        </div>
        <table style="width:100%;border-collapse:collapse;border:1px solid #E8E5F1;border-radius:10px;overflow:hidden;">
          <thead>
            <tr style="background:#F8F7FC;border-bottom:1px solid #E8E5F1;font-size:11px;color:#666980;">
              <th style="padding:9px 10px;text-align:center;width:42px;">ลำดับ</th>
              <th style="padding:9px 10px;text-align:left;">รหัสสินค้า</th>
              <th style="padding:9px 10px;text-align:left;">รายการอะไหล่</th>
              <th style="padding:9px 10px;text-align:right;">จำนวน</th>
              <th style="padding:9px 10px;text-align:center;">หน่วย</th>
              <th style="padding:9px 10px;text-align:right;">ราคา/หน่วย</th>
              <th style="padding:9px 10px;text-align:right;">รวมเงิน</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr style="background:#F8F7FC;">
              <td colspan="6" style="padding:10px 12px;text-align:right;font-size:12px;font-weight:700;color:#333547;">
                มูลค่ารวมทั้งเอกสาร (Total Amount)
              </td>
              <td style="padding:10px 10px;text-align:right;font-family:'JetBrains Mono',monospace;font-size:13px;font-weight:700;color:#1E2030;white-space:nowrap;">
                ${escapeHtml(formatCurrency(issue.totalAmount))}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <!-- Authorized Signatures -->
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:28px;">
        <div style="border:1px solid #E8E5F1;border-radius:10px;padding:14px 12px;text-align:center;background:#FCFCFE;">
          <div style="font-size:11px;font-weight:600;color:#666980;">ผู้ขอเบิก (Requester)</div>
          <div style="height:44px;border-bottom:1px dashed #B9B3CE;margin:8px 10px;"></div>
          <div style="font-size:12px;font-weight:600;color:#1E2030;">(${escapeHtml(issue.requesterName)})</div>
          <div style="font-size:10px;color:#666980;margin-top:3px;">วันที่ ${escapeHtml(issueDateStr)}</div>
        </div>

        <div style="border:1px solid #E8E5F1;border-radius:10px;padding:14px 12px;text-align:center;background:#FCFCFE;">
          <div style="font-size:11px;font-weight:600;color:#666980;">ผู้จ่าย / บันทึกคลัง (Storekeeper)</div>
          <div style="height:44px;border-bottom:1px dashed #B9B3CE;margin:8px 10px;"></div>
          <div style="font-size:12px;font-weight:600;color:#1E2030;">(${escapeHtml(issue.createdByName || '........................................')})</div>
          <div style="font-size:10px;color:#666980;margin-top:3px;">วันที่ ${escapeHtml(formatDate(issue.createdAt, settings.dateCalendar))}</div>
        </div>

        <div style="border:1px solid #E8E5F1;border-radius:10px;padding:14px 12px;text-align:center;background:#FCFCFE;">
          <div style="font-size:11px;font-weight:600;color:#666980;">ผู้อนุมัติ (Authorized Approver)</div>
          <div style="height:44px;border-bottom:1px dashed #B9B3CE;margin:8px 10px;"></div>
          <div style="font-size:12px;font-weight:600;color:#1E2030;">(${escapeHtml(issue.approvedByName || '........................................')})</div>
          <div style="font-size:10px;color:#666980;margin-top:3px;">
            ${issue.approvedByName ? `อนุมัติ/ตรวจสอบเมื่อ ${escapeHtml(updatedAtStr)}` : 'วันที่ ____ / ____ / ________'}
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div style="margin-top:18px;padding-top:10px;border-top:1px solid #E8E5F1;display:flex;justify-content:space-between;font-size:10px;color:#666980;">
        <span>เอกสารสร้างจากระบบ SpareCore ERP</span>
        <span>พิมพ์เมื่อ ${escapeHtml(generatedAtStr)}</span>
      </div>
    </div>
  `;

  document.body.appendChild(container);
  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
    const canvas = await html2canvas(container, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
      logging: false,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const imgWidthMm = pageWidthMm;
    const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width;

    const imgData = canvas.toDataURL('image/png');
    let heightLeft = imgHeightMm;
    let position = 0;

    pdf.addImage(imgData, 'PNG', 0, position, imgWidthMm, imgHeightMm);
    heightLeft -= pageHeightMm;

    while (heightLeft > 2) {
      position = heightLeft - imgHeightMm;
      pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, position, imgWidthMm, imgHeightMm);
      heightLeft -= pageHeightMm;
    }

    pdf.save(`${issue.docNo}.pdf`);
  } finally {
    document.body.removeChild(container);
  }
}
