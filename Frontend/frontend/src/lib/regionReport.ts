import { jsPDF } from 'jspdf'
import type { LiveMapRegion, MapPolygonPositions } from '../components/maps/types'

type RegionReportOptions = {
  region: LiveMapRegion
  visibleRegions: LiveMapRegion[]
  minScore: number
  desertsOnly: boolean
}

type Point = [number, number]

function getRiskLabel(region: LiveMapRegion) {
  if (region.isMedicalDesert || region.score < 10) return 'Critical'
  if (region.criticalCount > 0 || region.score < 40) return 'Moderate'
  return 'Good'
}

function buildRecommendation(region: LiveMapRegion) {
  const areaLabel = region.mode === 'location' ? 'location' : 'region'

  if (region.isMedicalDesert) {
    return `${region.name} is currently flagged as a medical desert. Prioritize readiness review, evidence validation, and targeted facility support for the ${region.criticalCount} critical facilities identified in this ${areaLabel}.`
  }

  if (region.criticalCount > 0) {
    return `${region.name} still has ${region.criticalCount} critical facilities despite a measurable ${areaLabel} footprint. Focus on readiness upgrades and evidence review before the area slips into desert status.`
  }

  return `${region.name} is one of the stronger mapped ${areaLabel}s in the current payload. Use it as an operating benchmark for readiness, evidence coverage, and service availability.`
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function formatTimestamp(date = new Date()) {
  return date.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function collectRings(positions: MapPolygonPositions): Point[][] {
  const rings: Point[][] = []

  const walk = (value: unknown) => {
    if (!Array.isArray(value)) return

    if (value.length > 0 && Array.isArray(value[0]) && typeof value[0][0] === 'number' && typeof value[0][1] === 'number') {
      rings.push((value as number[][]).map(([lat, lng]) => [lat, lng]))
      return
    }

    value.forEach((item) => walk(item))
  }

  walk(positions)
  return rings
}

function getRegionColor(region: LiveMapRegion) {
  if (region.isMedicalDesert || region.score < 10) return '#dc2626'
  if (region.criticalCount > 0 || region.score < 40) return '#facc15'
  return '#16a34a'
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function renderMapImage(selectedRegion: LiveMapRegion, visibleRegions: LiveMapRegion[]) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 760
  const ctx = canvas.getContext('2d')

  if (!ctx) {
    throw new Error('Canvas is not available for map rendering.')
  }

  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height)
  gradient.addColorStop(0, '#f8fcff')
  gradient.addColorStop(1, '#eef7f6')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.strokeStyle = '#dbeafe'
  ctx.lineWidth = 1
  for (let x = 70; x < canvas.width; x += 90) {
    ctx.beginPath()
    ctx.moveTo(x, 40)
    ctx.lineTo(x, canvas.height - 40)
    ctx.stroke()
  }
  for (let y = 60; y < canvas.height; y += 90) {
    ctx.beginPath()
    ctx.moveTo(40, y)
    ctx.lineTo(canvas.width - 40, y)
    ctx.stroke()
  }

  const allRings = visibleRegions.flatMap((region) => collectRings(region.positions))
  const allPoints = allRings.flat()
  const centroidPoints = visibleRegions
    .map((region) => (region.centroid && Array.isArray(region.centroid) && typeof region.centroid[0] === 'number' && typeof region.centroid[1] === 'number' ? ([region.centroid[0], region.centroid[1]] as Point) : null))
    .filter((point): point is Point => Boolean(point))
  const mapPoints = allPoints.length > 0 ? allPoints : centroidPoints
  const pointMap = allPoints.length === 0

  if (mapPoints.length === 0) {
    return canvas.toDataURL('image/png')
  }

  const latitudes = mapPoints.map(([lat]) => lat)
  const longitudes = mapPoints.map(([, lng]) => lng)

  const minLat = Math.min(...latitudes)
  const maxLat = Math.max(...latitudes)
  const minLng = Math.min(...longitudes)
  const maxLng = Math.max(...longitudes)
  const padding = 70
  const latRange = Math.max(maxLat - minLat, 0.0001)
  const lngRange = Math.max(maxLng - minLng, 0.0001)

  const project = ([lat, lng]: Point) => {
    const x = padding + ((lng - minLng) / lngRange) * (canvas.width - padding * 2)
    const y = canvas.height - padding - ((lat - minLat) / latRange) * (canvas.height - padding * 2)
    return { x, y }
  }

  if (pointMap) {
    visibleRegions.forEach((region) => {
      const center = region.centroid && Array.isArray(region.centroid) ? region.centroid : null
      if (!center || typeof center[0] !== 'number' || typeof center[1] !== 'number') return
      const point = project([center[0], center[1]])
      const color = getRegionColor(region)
      const radius = Math.min(34, Math.max(12, 9 + Math.sqrt(region.facilityCount) * 2.2))

      ctx.beginPath()
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
      ctx.fillStyle = region.id === selectedRegion.id ? `${color}CC` : `${color}80`
      ctx.strokeStyle = region.id === selectedRegion.id ? '#0f172a' : '#ffffff'
      ctx.lineWidth = region.id === selectedRegion.id ? 5 : 3
      ctx.fill()
      ctx.stroke()
    })
  } else {
    visibleRegions.forEach((region) => {
      const rings = collectRings(region.positions)
      const color = getRegionColor(region)

      rings.forEach((ring) => {
        if (ring.length < 3) return

        ctx.beginPath()
        ring.forEach((point, index) => {
          const projected = project(point)
          if (index === 0) ctx.moveTo(projected.x, projected.y)
          else ctx.lineTo(projected.x, projected.y)
        })
        ctx.closePath()
        ctx.fillStyle = region.id === selectedRegion.id ? `${color}AA` : `${color}4D`
        ctx.strokeStyle = region.id === selectedRegion.id ? '#0f172a' : '#cbd5e1'
        ctx.lineWidth = region.id === selectedRegion.id ? 4 : 1.4
        ctx.fill()
        ctx.stroke()
      })
    })
  }

  const selectedCenter = selectedRegion.centroid && Array.isArray(selectedRegion.centroid) ? selectedRegion.centroid : null
  if (selectedCenter && typeof selectedCenter[0] === 'number' && typeof selectedCenter[1] === 'number') {
    const point = project([selectedCenter[0], selectedCenter[1]])
    ctx.fillStyle = '#0284c7'
    ctx.beginPath()
    ctx.arc(point.x, point.y, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 4
    ctx.stroke()
  }

  roundRectPath(ctx, 44, 40, 250, 100, 28)
  ctx.fillStyle = 'rgba(255,255,255,0.92)'
  ctx.fill()
  ctx.strokeStyle = '#dbeafe'
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.fillStyle = '#64748b'
  ctx.font = '600 20px sans-serif'
  ctx.fillText(selectedRegion.mode === 'location' ? 'Location map focus' : 'Regional map focus', 68, 78)
  ctx.fillStyle = '#0f172a'
  ctx.font = '700 34px sans-serif'
  ctx.fillText(selectedRegion.name, 68, 120)

  ctx.fillStyle = '#64748b'
  ctx.font = '500 18px sans-serif'
  ctx.fillText(`${visibleRegions.length} visible ${selectedRegion.mode === 'location' ? 'locations' : 'regions'} in current analytical view`, 68, canvas.height - 28)

  return canvas.toDataURL('image/png')
}

function renderAnalysisDiagram(region: LiveMapRegion, visibleRegions: LiveMapRegion[]) {
  const canvas = document.createElement('canvas')
  canvas.width = 920
  canvas.height = 520
  const ctx = canvas.getContext('2d')

  if (!ctx) {
    throw new Error('Canvas is not available for chart rendering.')
  }

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const averageScore = visibleRegions.length > 0 ? visibleRegions.reduce((sum, item) => sum + item.score, 0) / visibleRegions.length : 0
  const maxFacilities = Math.max(...visibleRegions.map((item) => item.facilityCount), 1)
  const maxCritical = Math.max(...visibleRegions.map((item) => item.criticalCount), 1)

  const metrics = [
    { label: 'Readiness score', value: region.score, scale: 100, color: '#0284c7', suffix: '/100', decimals: 1 },
    { label: 'View average score', value: averageScore, scale: 100, color: '#475569', suffix: '/100', decimals: 1 },
    { label: 'Facility footprint', value: region.facilityCount, scale: maxFacilities, color: '#0f766e', suffix: ` / ${maxFacilities}`, decimals: 0 },
    { label: 'Critical facilities', value: region.criticalCount, scale: maxCritical, color: region.criticalCount > 0 ? '#dc2626' : '#94a3b8', suffix: ` / ${maxCritical}`, decimals: 0 },
  ]

  ctx.fillStyle = '#0f172a'
  ctx.font = '700 30px sans-serif'
  ctx.fillText('Operational analysis diagram', 48, 58)
  ctx.fillStyle = '#64748b'
  ctx.font = '500 18px sans-serif'
  ctx.fillText('Selected-region metrics compared with the current visible map context.', 48, 88)

  metrics.forEach((metric, index) => {
    const top = 142 + index * 88
    const width = 620
    const ratio = metric.scale > 0 ? Math.max(0, Math.min(metric.value / metric.scale, 1)) : 0

    ctx.fillStyle = '#334155'
    ctx.font = '600 20px sans-serif'
    ctx.fillText(metric.label, 48, top)

    roundRectPath(ctx, 48, top + 18, width, 18, 9)
    ctx.fillStyle = '#e2e8f0'
    ctx.fill()

    roundRectPath(ctx, 48, top + 18, Math.max(width * ratio, ratio > 0 ? 16 : 10), 18, 9)
    ctx.fillStyle = metric.color
    ctx.fill()

    ctx.fillStyle = '#0f172a'
    ctx.font = '700 22px sans-serif'
    ctx.fillText(`${metric.value.toFixed(metric.decimals)}${metric.suffix}`, 700, top + 34)
  })

  const rank = [...visibleRegions].sort((left, right) => right.score - left.score).findIndex((item) => item.id === region.id) + 1

  roundRectPath(ctx, 700, 150, 172, 210, 24)
  ctx.fillStyle = '#f8fafc'
  ctx.fill()
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.fillStyle = '#64748b'
  ctx.font = '600 16px sans-serif'
  ctx.fillText('Quick read', 724, 184)

  const quickFacts = [
    `Rank: ${rank || 1}/${Math.max(visibleRegions.length, 1)}`,
    region.isMedicalDesert ? 'Medical desert flag active' : 'No medical desert flag',
    region.hasMetrics ? 'Metrics available' : 'Geometry only',
  ]

  ctx.fillStyle = '#0f172a'
  ctx.font = '600 18px sans-serif'
  quickFacts.forEach((fact, index) => {
    ctx.fillText(fact, 724, 226 + index * 44)
  })

  return canvas.toDataURL('image/png')
}

function drawMetricCard(doc: jsPDF, x: number, y: number, width: number, label: string, value: string) {
  doc.setFillColor(248, 250, 252)
  doc.roundedRect(x, y, width, 62, 12, 12, 'F')
  doc.setFontSize(9)
  doc.setTextColor(100, 116, 139)
  doc.text(label.toUpperCase(), x + 12, y + 16)
  doc.setFontSize(22)
  doc.setTextColor(15, 23, 42)
  doc.text(value, x + 12, y + 42)
}

function drawSectionTitle(doc: jsPDF, title: string, x: number, y: number) {
  doc.setFontSize(15)
  doc.setTextColor(15, 23, 42)
  doc.text(title, x, y)
}

function drawKeyValueRow(doc: jsPDF, label: string, value: string, x: number, y: number, width: number) {
  doc.setFillColor(248, 250, 252)
  doc.roundedRect(x, y, width, 34, 8, 8, 'F')
  doc.setFontSize(10)
  doc.setTextColor(100, 116, 139)
  doc.text(label, x + 12, y + 14)
  doc.setFontSize(11)
  doc.setTextColor(15, 23, 42)
  doc.text(value, x + 12, y + 26)
}

function drawWrappedKeyValueRow(doc: jsPDF, label: string, value: string, x: number, y: number, width: number) {
  const lines = doc.splitTextToSize(value, width - 24)
  const height = Math.max(48, 26 + lines.length * 14)

  doc.setFillColor(248, 250, 252)
  doc.roundedRect(x, y, width, height, 8, 8, 'F')
  doc.setFontSize(10)
  doc.setTextColor(100, 116, 139)
  doc.text(label, x + 12, y + 14)
  doc.setFontSize(11)
  doc.setTextColor(15, 23, 42)
  doc.text(lines, x + 12, y + 28)

  return height
}

export async function generateRegionalReportPdf({ region, visibleRegions, minScore, desertsOnly }: RegionReportOptions) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 40
  const averageScore = visibleRegions.length > 0 ? visibleRegions.reduce((sum, item) => sum + item.score, 0) / visibleRegions.length : 0
  const totalCritical = visibleRegions.reduce((sum, item) => sum + item.criticalCount, 0)
  const scoreRank = [...visibleRegions].sort((left, right) => right.score - left.score).findIndex((item) => item.id === region.id) + 1
  const risk = getRiskLabel(region)
  const recommendation = buildRecommendation(region)
  const mapImage = renderMapImage(region, visibleRegions)
  const analysisDiagram = renderAnalysisDiagram(region, visibleRegions)

  doc.setFillColor(240, 249, 255)
  doc.rect(0, 0, pageWidth, 118, 'F')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(24)
  doc.setTextColor(2, 132, 199)
  doc.text('Pulseon.ai', margin, 40)

  doc.setFontSize(13)
  doc.setTextColor(71, 85, 105)
  doc.text('Regional Intelligence Report', margin, 60)

  doc.setFontSize(28)
  doc.setTextColor(15, 23, 42)
  doc.text(region.name, margin, 96)

  doc.setFillColor(risk === 'Critical' ? 254 : risk === 'Moderate' ? 254 : 220, risk === 'Critical' ? 226 : risk === 'Moderate' ? 243 : 252, risk === 'Critical' ? 226 : risk === 'Moderate' ? 199 : 231)
  doc.roundedRect(pageWidth - 148, 32, 108, 34, 17, 17, 'F')
  doc.setFontSize(12)
  doc.setTextColor(risk === 'Critical' ? 185 : risk === 'Moderate' ? 161 : 22, risk === 'Critical' ? 28 : risk === 'Moderate' ? 98 : 101, risk === 'Critical' ? 28 : risk === 'Moderate' ? 7 : 52)
  doc.text(risk.toUpperCase(), pageWidth - 124, 54)

  doc.setFontSize(10)
  doc.setTextColor(100, 116, 139)
  doc.text(`Generated ${formatTimestamp()}`, pageWidth - 174, 90)

  const cardY = 118
  const cardWidth = (pageWidth - margin * 2 - 18) / 4
  drawMetricCard(doc, margin, cardY, cardWidth, 'Readiness', `${region.score.toFixed(1)}/100`)
  drawMetricCard(doc, margin + cardWidth + 6, cardY, cardWidth, 'Facilities', region.facilityCount.toString())
  drawMetricCard(doc, margin + (cardWidth + 6) * 2, cardY, cardWidth, 'Critical', region.criticalCount.toString())
  drawMetricCard(doc, margin + (cardWidth + 6) * 3, cardY, cardWidth, 'View rank', `${scoreRank || 1}/${Math.max(visibleRegions.length, 1)}`)

  doc.addImage(mapImage, 'PNG', margin, 206, 450, 230)
  doc.addImage(analysisDiagram, 'PNG', pageWidth - margin - 270, 206, 270, 230)

  drawSectionTitle(doc, 'Executive recommendation', margin, 470)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(71, 85, 105)
  const recommendationLines = doc.splitTextToSize(recommendation, 470)
  doc.text(recommendationLines, margin, 492)

  drawSectionTitle(doc, 'Current-view context', pageWidth - margin - 240, 470)
  drawKeyValueRow(doc, 'Medical desert status', region.isMedicalDesert ? 'Flagged' : 'Not flagged', pageWidth - margin - 240, 486, 240)
  drawKeyValueRow(doc, 'Metrics coverage', region.hasMetrics ? 'Available' : 'Geometry only', pageWidth - margin - 240, 526, 240)
  drawKeyValueRow(doc, 'Visible average', `${averageScore.toFixed(1)}/100`, pageWidth - margin - 240, 566, 240)
  drawKeyValueRow(doc, 'Critical share', `${totalCritical > 0 ? ((region.criticalCount / totalCritical) * 100).toFixed(1) : '0.0'}%`, pageWidth - margin - 240, 606, 240)
  drawKeyValueRow(doc, 'Filter context', `${desertsOnly ? 'Deserts only' : 'All regions'} | min ${minScore}`, pageWidth - margin - 240, 646, 240)

  doc.addPage()
  doc.setFillColor(248, 250, 252)
  doc.rect(0, 0, pageWidth, pageHeight, 'F')

  drawSectionTitle(doc, 'Structured regional profile', margin, 48)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(100, 116, 139)
  doc.text('Operational details for the selected region, generated from the live map and summary payloads.', margin, 68)

  const profileRows = [
    ['Region', region.name],
    ['Boundary type', region.shapeType ?? 'Regional boundary'],
    ['Country / group', region.countryCode ?? 'N/A'],
    ['Selected risk label', risk],
    ['Readiness score', `${region.score.toFixed(1)}/100`],
    ['Facilities in region', region.facilityCount.toString()],
    ['Critical facilities', region.criticalCount.toString()],
    ['Metrics source', region.hasMetrics ? 'Summary + geometry joined' : 'Geometry only'],
  ]

  const leftColumnX = margin
  const leftColumnWidth = 330
  const rightColumnX = 410
  const rightColumnWidth = pageWidth - rightColumnX - margin

  let leftCursor = 96
  profileRows.slice(0, 4).forEach(([label, value]) => {
    leftCursor += drawWrappedKeyValueRow(doc, label, value, leftColumnX, leftCursor, leftColumnWidth) + 10
  })

  drawSectionTitle(doc, 'Operational metrics', leftColumnX, leftCursor + 12)
  leftCursor += 28
  profileRows.slice(4).forEach(([label, value]) => {
    leftCursor += drawWrappedKeyValueRow(doc, label, value, leftColumnX, leftCursor, leftColumnWidth) + 10
  })

  drawSectionTitle(doc, 'Interpretation notes', rightColumnX, 96)
  doc.setFontSize(11)
  doc.setTextColor(71, 85, 105)
  const interpretation = [
    `${region.name} ranks ${scoreRank || 1} out of ${Math.max(visibleRegions.length, 1)} visible regions by readiness score in the current map context.`,
    region.criticalCount > 0
      ? `The presence of ${region.criticalCount} critical facilities means the region still needs targeted readiness intervention even if aggregate performance is acceptable.`
      : 'No critical facilities are currently surfaced for this region in the live summary feed.',
    region.isMedicalDesert
      ? 'Because the region is flagged as a medical desert, readiness review and evidence-backed facility support should be treated as a priority.'
      : 'The region is not currently classified as a medical desert, which makes it a good benchmark candidate if operationally stable.',
  ]

  let rightCursor = 122
  interpretation.forEach((item, index) => {
    const bulletY = rightCursor + index * 66
    doc.setFillColor(14, 165, 233)
    doc.circle(rightColumnX + 6, bulletY - 4, 3, 'F')
    const lines = doc.splitTextToSize(item, rightColumnWidth - 24)
    doc.text(lines, rightColumnX + 18, bulletY)
  })

  drawSectionTitle(doc, 'Peer reference snapshot', rightColumnX, 336)
  const peerRows = [...visibleRegions]
    .sort((left, right) => right.score - left.score)
    .slice(0, 4)
    .map((item) => `${item.name} | ${item.score.toFixed(1)}/100 | ${item.criticalCount} critical`)

  rightCursor = 360
  peerRows.forEach((row, index) => {
    rightCursor += drawWrappedKeyValueRow(doc, `Peer ${index + 1}`, row, rightColumnX, rightCursor, rightColumnWidth) + 10
  })

  doc.save(`${slugify(region.name)}-regional-report.pdf`)
}
