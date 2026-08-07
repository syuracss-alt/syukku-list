export const STATUSES = ['입금 대기', '결제 완료', '디자인', '디자인 컨펌', '이식', '이식 컨펌', '완료']

export const WORK_OPTIONS = {
  커스텀: 70000,
  라이트: 60000,
  오마카세: 60000
}

export const SETTLEMENT_PLATFORMS = ['아트머그', '크레페', '그 외']

export function getDesignerSettlement(optionName, platform) {
  const baseFee = Number(WORK_OPTIONS[optionName] || 0)
  if (!baseFee) return 0

  if (platform === '아트머그') {
    // 아트머그: 수수료 11% 차감 후, 남은 금액에서 원천징수 3.3%
    return Math.round(baseFee * 0.89 * 0.967)
  }

  if (platform === '크레페') {
    // 크레페: 수수료 10% 차감
    return Math.round(baseFee * 0.9)
  }

  return baseFee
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
  start_date: '',
  due_date: '',
  price: '',
  designer_fee: '',
  designer_paid: false,
  notes: '',
  material_url: ''
}
