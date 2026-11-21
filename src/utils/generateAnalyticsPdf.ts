import { jsPDF } from 'jspdf';
import type { WebAnalyticsSuccessResponse } from '../types/analytics';

function formatDisplayDate(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export async function generateAnalyticsPdf(
  data: WebAnalyticsSuccessResponse
): Promise<string> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const generatedAt = new Date();
  const generatedStr = generatedAt.toLocaleString('es-ES', {
    timeZone: data.timeZone || 'America/Havana',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const periodRangeText =
    data.startDate === data.endDate
      ? formatDisplayDate(data.startDate)
      : `${formatDisplayDate(data.startDate)} al ${formatDisplayDate(data.endDate)}`;

  const drawHeader = (isContinuation = false) => {
    doc.setFillColor(30, 30, 30); // #1E1E1E
    doc.rect(margin, y, contentWidth, isContinuation ? 15 : 30, 'F');

    doc.setTextColor(237, 223, 203); // #EADFCB
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isContinuation ? 11 : 16);
    doc.text(
      'DOÑA GLORIA — BAR TERRAZA',
      margin + 6,
      y + (isContinuation ? 7 : 12)
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isContinuation ? 8 : 10);
    doc.setTextColor(227, 184, 124); // #E3B87C
    doc.text(
      isContinuation
        ? 'Informe de Estadísticas Web (Continuación)'
        : 'INFORME OFICIAL DE ESTADÍSTICAS WEB',
      margin + 6,
      y + (isContinuation ? 12 : 20)
    );

    if (!isContinuation) {
      doc.setFontSize(8);
      doc.setTextColor(255, 251, 242);
      doc.text(
        `Período: ${data.periodLabel} (${periodRangeText})`,
        pageWidth - margin - 6,
        y + 12,
        { align: 'right' }
      );
      doc.setTextColor(190, 185, 180);
      doc.text(
        `Generado: ${generatedStr}`,
        pageWidth - margin - 6,
        y + 19,
        { align: 'right' }
      );
      doc.text(
        `Fuente: Vercel Web Analytics (${data.domain || 'dgloria.vercel.app'})`,
        pageWidth - margin - 6,
        y + 25,
        { align: 'right' }
      );
    }

    y += isContinuation ? 19 : 36;
  };

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - margin - 14) {
      doc.addPage();
      y = margin;
      drawHeader(true);
    }
  };

  const drawSectionTitle = (title: string) => {
    checkPageBreak(14);
    doc.setFillColor(155, 27, 48); // #9B1B30
    doc.rect(margin, y, contentWidth, 7.5, 'F');
    doc.setTextColor(255, 251, 242);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(title.toUpperCase(), margin + 4, y + 5.2);
    y += 10;
  };

  // 1. Encabezado principal
  drawHeader(false);

  // 2. Tarjetas de Resumen KPI
  drawSectionTitle('Resumen del Período');
  const cardGap = 4;
  const cardWidth = (contentWidth - cardGap) / 2;
  const cardHeight = 20;

  const kpis = [
    {
      title: 'VISITANTES',
      value: data.overview.visitors.toLocaleString('es-ES'),
      subtitle: 'Identificador diario anónimo',
    },
    {
      title: 'VISITAS / PÁGINAS VISTAS',
      value: data.overview.pageviews.toLocaleString('es-ES'),
      subtitle: 'Visualizaciones totales de páginas',
    },
    {
      title: 'VISITANTES DEL MENÚ',
      value: data.menu.visitors.toLocaleString('es-ES'),
      subtitle: 'Acceso a la carta (/menu)',
    },
    {
      title: 'VISITAS AL MENÚ',
      value: data.menu.pageviews.toLocaleString('es-ES'),
      subtitle: 'Visualizaciones de la carta (/menu)',
    },
  ];

  for (let idx = 0; idx < kpis.length; idx++) {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = margin + col * (cardWidth + cardGap);
    const cardY = y + row * (cardHeight + cardGap);

    doc.setFillColor(252, 249, 242); // #FCF9F2
    doc.setDrawColor(234, 223, 203); // #EADFCB
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(155, 27, 48);
    doc.text(kpis[idx].title, x + 4, cardY + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(30, 30, 30);
    doc.text(kpis[idx].value, x + 4, cardY + 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(110, 105, 100);
    doc.text(kpis[idx].subtitle, x + 4, cardY + 18);
  }

  y += cardHeight * 2 + cardGap + 4;

  // Nota aclaratoria de privacidad diaria
  doc.setFillColor(246, 241, 231);
  doc.setDrawColor(227, 184, 124);
  doc.roundedRect(margin, y, contentWidth, 11, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(75, 70, 65);
  const privacyLines = doc.splitTextToSize(
    'Nota metodológica: El identificador anónimo de visitante de Vercel se renueva diariamente. Los datos no representan personas identificadas ni permiten seguir a una misma persona entre días distintos.',
    contentWidth - 8
  );
  doc.text(privacyLines, margin + 4, y + 4.5);
  y += 15;

  // 3. Gráfico de Evolución de Visitas
  drawSectionTitle(
    `Evolución de Visitas (${data.granularity === 'hour' ? 'por hora' : 'por día'})`
  );
  checkPageBreak(58);

  const chartBoxHeight = 52;
  doc.setFillColor(252, 249, 242);
  doc.setDrawColor(234, 223, 203);
  doc.roundedRect(margin, y, contentWidth, chartBoxHeight, 1.5, 1.5, 'FD');

  // Leyenda del gráfico
  doc.setFillColor(155, 27, 48);
  doc.rect(margin + 6, y + 4, 4, 3, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(40, 40, 40);
  doc.text('Páginas vistas', margin + 12, y + 6.5);

  doc.setFillColor(196, 146, 75);
  doc.rect(margin + 44, y + 4, 4, 3, 'F');
  doc.text('Visitantes', margin + 50, y + 6.5);

  if (data.evolution.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 115, 110);
    doc.text(
      'Sin datos de evolución registrados en el período seleccionado.',
      margin + contentWidth / 2,
      y + 28,
      { align: 'center' }
    );
  } else {
    const plotLeft = margin + 12;
    const plotRight = margin + contentWidth - 6;
    const plotTop = y + 12;
    const plotBottom = y + chartBoxHeight - 10;
    const plotWidth = plotRight - plotLeft;
    const plotHeight = plotBottom - plotTop;

    const maxVal = Math.max(
      1,
      ...data.evolution.flatMap((pt) => [pt.pageviews, pt.visitors])
    );

    doc.setDrawColor(225, 218, 205);
    doc.setLineWidth(0.2);
    for (let step = 0; step <= 2; step++) {
      const gy = plotBottom - (plotHeight * step) / 2;
      doc.line(plotLeft, gy, plotRight, gy);
      const valLabel = Math.round((maxVal * step) / 2);
      doc.setFontSize(6.5);
      doc.setTextColor(120, 115, 110);
      doc.text(String(valLabel), plotLeft - 2, gy + 1, { align: 'right' });
    }

    const count = data.evolution.length;
    const slotWidth = plotWidth / count;
    const barWidth = Math.min(5.5, Math.max(1.5, (slotWidth * 0.72) / 2));
    const labelStep = count > 16 ? Math.ceil(count / 10) : count > 8 ? 2 : 1;

    data.evolution.forEach((pt, idx) => {
      const centerX = plotLeft + idx * slotWidth + slotWidth / 2;
      const pvH = (pt.pageviews / maxVal) * plotHeight;
      const visH = (pt.visitors / maxVal) * plotHeight;

      if (pvH > 0) {
        doc.setFillColor(155, 27, 48);
        doc.rect(centerX - barWidth - 0.3, plotBottom - pvH, barWidth, pvH, 'F');
      }
      if (visH > 0) {
        doc.setFillColor(196, 146, 75);
        doc.rect(centerX + 0.3, plotBottom - visH, barWidth, visH, 'F');
      }

      if (idx % labelStep === 0 || idx === count - 1) {
        doc.setFontSize(6.2);
        doc.setTextColor(90, 85, 80);
        doc.text(pt.label, centerX, plotBottom + 4.5, { align: 'center' });
      }
    });
  }

  y += chartBoxHeight + 6;

  // 4. Procedencia por Países
  drawSectionTitle('Procedencia por Países');
  if (data.countries.length === 0) {
    checkPageBreak(12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(110, 105, 100);
    doc.text(
      'No hay distribución por países registrada para este período.',
      margin + 2,
      y + 4
    );
    y += 10;
  } else {
    checkPageBreak(14);
    doc.setFillColor(240, 234, 222);
    doc.rect(margin, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(40, 40, 40);
    doc.text('País', margin + 3, y + 4.5);
    doc.text('Visitantes', margin + contentWidth - 36, y + 4.5, {
      align: 'right',
    });
    doc.text('% del total', margin + contentWidth - 4, y + 4.5, {
      align: 'right',
    });
    y += 7.5;

    for (const c of data.countries.slice(0, 15)) {
      checkPageBreak(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(30, 30, 30);
      doc.text(`${c.countryName} (${c.countryCode})`, margin + 3, y + 4.2);
      doc.text(
        c.visitors.toLocaleString('es-ES'),
        margin + contentWidth - 36,
        y + 4.2,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(155, 27, 48);
      doc.text(`${c.percentage.toFixed(1)}%`, margin + contentWidth - 4, y + 4.2, {
        align: 'right',
      });
      doc.setDrawColor(234, 223, 203);
      doc.line(margin, y + 6, margin + contentWidth, y + 6);
      y += 6.5;
    }
    y += 4;
  }

  // 5. Páginas Más Visitadas
  drawSectionTitle('Páginas Públicas Más Visitadas');
  if (data.pages.length === 0) {
    checkPageBreak(12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(110, 105, 100);
    doc.text(
      'No hay páginas registradas para este período.',
      margin + 2,
      y + 4
    );
    y += 10;
  } else {
    checkPageBreak(14);
    doc.setFillColor(240, 234, 222);
    doc.rect(margin, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(40, 40, 40);
    doc.text('Ruta / Página', margin + 3, y + 4.5);
    doc.text('Páginas vistas', margin + contentWidth - 36, y + 4.5, {
      align: 'right',
    });
    doc.text('Visitantes', margin + contentWidth - 4, y + 4.5, {
      align: 'right',
    });
    y += 7.5;

    for (const p of data.pages.slice(0, 15)) {
      checkPageBreak(7.5);
      const isHighlight = p.isHome || p.isMenu;
      doc.setFont('helvetica', isHighlight ? 'bold' : 'normal');
      doc.setFontSize(8);
      doc.setTextColor(
        isHighlight ? 155 : 30,
        isHighlight ? 27 : 30,
        isHighlight ? 48 : 30
      );
      const labelText = isHighlight ? p.label : p.path;
      doc.text(
        doc.splitTextToSize(labelText, contentWidth - 65)[0],
        margin + 3,
        y + 4.2
      );
      doc.setTextColor(30, 30, 30);
      doc.text(
        p.pageviews.toLocaleString('es-ES'),
        margin + contentWidth - 36,
        y + 4.2,
        { align: 'right' }
      );
      doc.text(
        p.visitors.toLocaleString('es-ES'),
        margin + contentWidth - 4,
        y + 4.2,
        { align: 'right' }
      );
      doc.setDrawColor(234, 223, 203);
      doc.line(margin, y + 6, margin + contentWidth, y + 6);
      y += 6.5;
    }
    y += 4;
  }

  // 6. Procedencia del Tráfico (Referrers)
  drawSectionTitle('Procedencia del Tráfico (Referencias)');
  if (data.referrers.length === 0) {
    checkPageBreak(12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(110, 105, 100);
    doc.text(
      'Sin referencias registradas en este período.',
      margin + 2,
      y + 4
    );
    y += 10;
  } else {
    checkPageBreak(14);
    doc.setFillColor(240, 234, 222);
    doc.rect(margin, y, contentWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(40, 40, 40);
    doc.text('Origen / Dominio', margin + 3, y + 4.5);
    doc.text('Visitantes', margin + contentWidth - 36, y + 4.5, {
      align: 'right',
    });
    doc.text('Páginas vistas', margin + contentWidth - 4, y + 4.5, {
      align: 'right',
    });
    y += 7.5;

    for (const r of data.referrers.slice(0, 15)) {
      checkPageBreak(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(30, 30, 30);
      doc.text(
        doc.splitTextToSize(r.label || r.hostname, contentWidth - 65)[0],
        margin + 3,
        y + 4.2
      );
      doc.text(
        r.visitors.toLocaleString('es-ES'),
        margin + contentWidth - 36,
        y + 4.2,
        { align: 'right' }
      );
      doc.text(
        r.pageviews.toLocaleString('es-ES'),
        margin + contentWidth - 4,
        y + 4.2,
        { align: 'right' }
      );
      doc.setDrawColor(234, 223, 203);
      doc.line(margin, y + 6, margin + contentWidth, y + 6);
      y += 6.5;
    }
    y += 4;
  }

  // Pie de página
  checkPageBreak(12);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(125, 120, 115);
  doc.text(
    'Doña Gloria Bar-Terraza · Bayamo, Cuba · Informe generado desde Gestión Web con datos oficiales de Vercel Web Analytics.',
    pageWidth / 2,
    y + 4,
    { align: 'center' }
  );

  const fileName = `Informe_Estadisticas_Dona_Gloria_${data.period}_${data.endDate}.pdf`;
  doc.save(fileName);
  return fileName;
}
