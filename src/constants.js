export const STATUSES = ['입금 대기', '결제 완료', '디자인', '디자인 컨펌', '이식', '이식 컨펌', '완료']

export const WORK_OPTIONS = {
  커스텀: 70000,
  라이트: 60000,
  오마카세: 60000
}

export const SETTLEMENT_PLATFORMS = ['아트머그', '크레페', '그 외']

export const DESIGNER_SHARE = 28
export const PLATFORM_PAYOUT = { 아트머그: 89, 크레페: 90, '그 외': 100 }

// 총 결제액이 있으면 28% 분배, 없으면 기존 옵션별 기준액.
// 판매처 수수료만 차감한 뒤 100원 단위 올림 (아트머그 원천세 제외).
export function getDesignerSettlement(optionName, platform, price = '', mode = 'ratio') {
  const payout = PLATFORM_PAYOUT[platform] ?? 100
  const hasPrice = price !== '' && price != null && Number.isFinite(Number(price)) && Number(price) > 0
  if (mode === 'ratio' && hasPrice) {
    return Math.ceil(Number(price) * DESIGNER_SHARE * payout / 1000000) * 100
  }
  const baseFee = Number(WORK_OPTIONS[optionName] || 0)
  return Math.ceil(baseFee * payout / 10000) * 100
}

export function getUnpaidDesignerTasks(tasks) {
  return tasks.filter((task) => !task.designer_paid)
}

export const STATUS_META = {
  '입금 대기': { className: 'status waiting', short: '입금' },
  '결제 완료': { className: 'status paid', short: '결제' },
  디자인: { className: 'status design', short: '디자인' },
  '디자인 컨펌': { className: 'status designConfirm', short: '컨펌' },
  이식: { className: 'status implement', short: '이식' },
  '이식 컨펌': { className: 'status implementConfirm', short: '검수' },
  완료: { className: 'status done', short: '완료' }
}

export const EMPTY_TASK = {
  client: '',
  option_name: '',
  settlement_platform: '그 외',
  extra_options: '',
  status: '입금 대기',
  due_date: '',
  price: '',
  designer_fee: '',
  designer_paid: false,
  notes: ''
}
