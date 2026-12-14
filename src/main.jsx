import React, { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, EyeOff, KeyRound, LayoutDashboard, Pencil, Plus, Save, Search, Trash2 } from 'lucide-react'
import { supabase, hasSupabaseConfig } from './supabase'
import { EMPTY_TASK, SETTLEMENT_PLATFORMS, STATUS_META, STATUSES, WORK_OPTIONS, DESIGNER_SHARE, PLATFORM_PAYOUT, getDesignerSettlement, getUnpaidDesignerTasks } from './constants'
import { currency, formatDate, getMonthMatrix, isThisMonth, sameDate, toInputDate } from './date'
import './styles.css'

function App() {
  if (!hasSupabaseConfig) return <SetupGuide />
  return <Scheduler />
}

function PageShell({ children }) {
  return <div className="page">{children}</div>
}

function SetupGuide() {
  return (
    <PageShell>
      <div className="setupCard">
        <h1>슈꾸 작업시트</h1>
        <p>Supabase 환경변수를 먼저 설정해 주세요.</p>
        <div className="codeBox">VITE_SUPABASE_URL<br />VITE_SUPABASE_ANON_KEY</div>
      </div>
    </PageShell>
  )
}

function Scheduler() {
  const adminPassword = import.meta.env.VITE_ADMIN_PASSWORD || ''
  const [isAdmin, setIsAdmin] = useState(() => localStorage.getItem('syukku-admin') === '1')
  const [tasks, setTasks] = useState([])
  const [month, setMonth] = useState(new Date())
  const [selectedDate, setSelectedDate] = useState(toInputDate(new Date()))
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('전체')
  const [hideCompletedInCalendar, setHideCompletedInCalendar] = useState(() => localStorage.getItem('syukku-hide-completed-calendar') === '1')
  const [editingTask, setEditingTask] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [detailTask, setDetailTask] = useState(null)
  const [unpaidOpen, setUnpaidOpen] = useState(false)
  const [loadError, setLoadError] = useState('')

  function toggleAdmin() {
    if (isAdmin) {
      localStorage.removeItem('syukku-admin')
      setIsAdmin(false)
      return
    }
    if (!adminPassword) {
      window.alert('Netlify 환경변수에 VITE_ADMIN_PASSWORD를 먼저 등록해 주세요.')
      return
    }
    const input = window.prompt('관리자 비밀번호를 입력해 주세요.')
    if (input === adminPassword) {
      localStorage.setItem('syukku-admin', '1')
      setIsAdmin(true)
    } else if (input !== null) {
      window.alert('비밀번호가 맞지 않아요.')
    }
  }

  async function loadTasks() {
    // Supabase 기본 조회 제한을 넘어도 모든 기간의 작업을 포함.
    const all = []
    const pageSize = 500
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from('tasks').select('*')
        .order('due_date', { ascending: true, nullsFirst: false }).order('id', { ascending: true })
        .range(offset, offset + pageSize - 1)
      if (error) { setLoadError(error.message); return }
      all.push(...(data || []))
      if (!data || data.length < pageSize) break
    }
    setTasks(all)
    setLoadError('')
  }

  useEffect(() => {
    loadTasks()
    const channel = supabase.channel('tasks-changes').on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, loadTasks).subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      const text = `${task.client} ${task.option_name} ${task.settlement_platform || ''} ${task.extra_options} ${task.notes}`.toLowerCase()
      const matchQuery = text.includes(query.toLowerCase())
      const matchStatus = statusFilter === '전체' || task.status === statusFilter
      return matchQuery && matchStatus
    })
  }, [tasks, query, statusFilter])

  const activeMonthTasks = useMemo(() => filteredTasks.filter((task) => isThisMonth(task.due_date, month) && task.status !== '완료'), [filteredTasks, month])
  const completedMonthTasks = useMemo(() => filteredTasks.filter((task) => isThisMonth(task.due_date, month) && task.status === '완료'), [filteredTasks, month])

  useEffect(() => {
    localStorage.setItem('syukku-hide-completed-calendar', hideCompletedInCalendar ? '1' : '0')
  }, [hideCompletedInCalendar])
  const unpaidDesignerTasks = useMemo(() => getUnpaidDesignerTasks(tasks), [tasks])
  const unpaidDesignerTotal = useMemo(() => unpaidDesignerTasks.reduce((sum, task) => sum + Number(task.designer_fee || 0), 0), [unpaidDesignerTasks])
  const waitingCount = useMemo(() => tasks.filter((task) => task.status === '입금 대기').length, [tasks])
  const confirmCount = useMemo(() => tasks.filter((task) => ['디자인 컨펌', '이식 컨펌'].includes(task.status)).length, [tasks])

  function openNewTask() {
    setEditingTask(null)
    setFormOpen(true)
  }

  function openEditTask(task) {
    setEditingTask(task)
    setFormOpen(true)
  }

  async function saveTask(values) {
    if (!isAdmin) return
    setBusy(true)
    // 명시적인 저장 필드만 전송: 기존 시작일, 자료 링크 및 생성 정보 보존.
    const payload = {
      client: values.client,
      option_name: values.option_name,
      settlement_platform: values.settlement_platform || '그 외',
      extra_options: values.extra_options,
      status: values.status,
      due_date: values.due_date || null,
      price: Number(values.price || 0),
      designer_fee: Number(values.designer_fee || 0),
      designer_paid: Boolean(values.designer_paid),
      notes: values.notes,
      updated_at: new Date().toISOString()
    }
    const { error } = editingTask?.id
      ? await supabase.from('tasks').update(payload).eq('id', editingTask.id)
      : await supabase.from('tasks').insert(payload)
    if (error) {
      window.alert(`저장에 실패했어요: ${error.message}`)
      setBusy(false)
      return
    }
    setFormOpen(false)
    setEditingTask(null)
    await loadTasks()
    setBusy(false)
  }

  async function deleteTask(task) {
    if (!isAdmin || !task?.id) return false
    const ok = window.confirm(`${task.client || '클라이언트 미입력'} 작업을 삭제할까요?`)
    if (!ok) return false

    const { error } = await supabase.from('tasks').delete().eq('id', task.id)
    if (error) {
      window.alert(`삭제에 실패했어요: ${error.message}`)
      return false
    }

    await loadTasks()
    return true
  }

  async function quickUpdate(task, patch) {
    if (!isAdmin) return
    const { error } = await supabase.from('tasks').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', task.id)
    if (error) { window.alert(`수정에 실패했어요: ${error.message}`); return false }
    await loadTasks()
    return true
  }

  return (
    <PageShell>
      <header className="topbar">
        <div>
          <div className="eyebrow">슈꾸 작업시트</div>
          <h1>작업 스케줄러</h1>
        </div>
        <div className="headerActions">
          <div className="userBadge"><KeyRound size={16} />{isAdmin ? '관리자 모드' : '조회 모드'}<span>{isAdmin ? '수정 가능' : '확인용'}</span></div>
          {isAdmin && <button onClick={openNewTask}><Plus size={18} />작업 등록</button>}
          <button className="ghostButton compact" onClick={toggleAdmin}>{isAdmin ? '관리자 잠금' : '관리자 열기'}</button>
        </div>
      </header>

      <section className="summaryGrid">
        <SummaryCard title="입금 대기" value={`${waitingCount}건`} />
        <SummaryCard title="컨펌 대기" value={`${confirmCount}건`} />
        <SummaryCard title="이번 달 일정" value={`${activeMonthTasks.length}건`} />
        <SummaryCard title="디자이너 미정산" value={currency(unpaidDesignerTotal)} hint={`전체 기간 ${unpaidDesignerTasks.length}건 · 목록 보기`} onClick={() => setUnpaidOpen(true)} />
      </section>

      {loadError && <p className="loadError" role="alert">작업 목록을 불러오지 못했어요. {loadError} <button onClick={loadTasks}>다시 불러오기</button></p>}
      <section className="toolbar">
        <div className="searchBox"><Search size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="클라이언트, 옵션, 비고 검색" /></div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option>전체</option>
          {STATUSES.map((status) => <option key={status}>{status}</option>)}
        </select>
      </section>

      <main className="mainGrid">
        <CalendarPanel month={month} setMonth={setMonth} selectedDate={selectedDate} setSelectedDate={setSelectedDate} tasks={filteredTasks} hideCompleted={hideCompletedInCalendar} setHideCompleted={setHideCompletedInCalendar} />
        <MonthPanel activeTasks={activeMonthTasks} completedTasks={completedMonthTasks} month={month} onDetail={setDetailTask} />
      </main>

      {unpaidOpen && !formOpen && !detailTask && <UnpaidModal tasks={unpaidDesignerTasks} total={unpaidDesignerTotal} isAdmin={isAdmin} onClose={() => setUnpaidOpen(false)} onDetail={setDetailTask} onQuickUpdate={quickUpdate} />}
      {detailTask && <TaskDetailModal task={detailTask} isAdmin={isAdmin} onClose={() => setDetailTask(null)} onEdit={(task) => { setDetailTask(null); openEditTask(task) }} onDelete={async (task) => { const deleted = await deleteTask(task); if (deleted) setDetailTask(null) }} />}
      {formOpen && <TaskModal task={editingTask} onClose={() => setFormOpen(false)} onSave={saveTask} busy={busy} />}
    </PageShell>
  )
}

function SummaryCard({ title, value, hint, onClick }) {
  const contents = <><span>{title}</span><strong>{value}</strong>{hint && <small>{hint} <ChevronRight size={14} /></small>}</>
  return onClick
    ? <button type="button" className="summaryCard summaryAction" onClick={onClick}>{contents}</button>
    : <div className="summaryCard">{contents}</div>
}

function UnpaidModal({ tasks, total, isAdmin, onClose, onDetail, onQuickUpdate }) {
  const [pending, setPending] = useState(null)
  async function markPaid(task) {
    if (pending || !window.confirm(`${task.client} · ${currency(task.designer_fee)}\n디자이너 정산을 완료 처리할까요?`)) return
    setPending(task.id)
    try { await onQuickUpdate(task, { designer_paid: true }) }
    finally { setPending(null) }
  }
  return (
    <div className="modalBackdrop" onMouseDown={onClose}>
      <section className="modal unpaidModal" role="dialog" aria-modal="true" aria-label="전체 기간 디자이너 미정산" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modalHeader"><h2>디자이너 미정산</h2><button type="button" onClick={onClose}>닫기</button></div>
        <div className="unpaidOverview"><div><span>전체 기간 · {tasks.length}건</span><strong>{currency(total)}</strong></div><p>날짜와 작업 상태에 관계없이 정산 미완료인 작업을 모두 표시해요. 입금 대기 건도 포함돼요.</p></div>
        <div className="unpaidList">
          {!tasks.length && <div className="empty">미정산 작업이 없어요.</div>}
          {tasks.map(task => <article className="unpaidRow" key={task.id}>
            <button className="unpaidInfo" type="button" onClick={() => onDetail(task)}>
              <div className="unpaidName"><strong>{task.client || '클라이언트 미입력'}</strong><StatusBadge status={task.status} /></div>
              <small>{task.due_date || '마감일 미정'} · {task.option_name || '옵션 미정'} · {task.settlement_platform || '그 외'}</small>
            </button>
            <div className="unpaidAmount"><strong>{currency(task.designer_fee)}</strong>{!Number(task.designer_fee) && <small>금액 확인 필요</small>}</div>
            {isAdmin && <button type="button" className="settleButton" disabled={Boolean(pending)} onClick={() => markPaid(task)}><CheckCircle2 size={16} />정산 완료</button>}
          </article>)}
        </div>
      </section>
    </div>
  )
}

function CalendarPanel({ month, setMonth, selectedDate, setSelectedDate, tasks, hideCompleted, setHideCompleted }) {
  const dates = getMonthMatrix(month)
  const currentMonth = month.getMonth()
  const today = new Date()

  function moveMonth(delta) {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1)
    setMonth(next)
  }

  return (
    <section className="card calendarCard">
      <div className="cardHeader">
        <div><CalendarDays size={20} /><h2>{month.getFullYear()}년 {month.getMonth() + 1}월</h2></div>
        <div className="calendarHeaderActions">
          <button
            type="button"
            className={hideCompleted ? 'hideCompletedButton active' : 'hideCompletedButton'}
            onClick={() => setHideCompleted((prev) => !prev)}
            aria-pressed={hideCompleted}
          >
            <EyeOff size={16} />
            {hideCompleted ? '완료 숨김 중' : '완료된 항목 보지 않기'}
          </button>
          <div className="monthButtons"><button onClick={() => moveMonth(-1)}><ChevronLeft size={18} /></button><button onClick={() => moveMonth(1)}><ChevronRight size={18} /></button></div>
        </div>
      </div>
      <div className="weekdays">{['일', '월', '화', '수', '목', '금', '토'].map((day) => <span key={day}>{day}</span>)}</div>
      <div className="calendarGrid">
        {dates.map((date) => {
          const key = toInputDate(date)
          const dayTasks = tasks.filter((task) => task.due_date === key && (!hideCompleted || task.status !== '완료'))
          const statusCounts = dayTasks.reduce((acc, task) => {
            acc[task.status] = (acc[task.status] || 0) + 1
            return acc
          }, {})
          return (
            <button key={key} className={`dayCell ${date.getMonth() !== currentMonth ? 'muted' : ''} ${selectedDate === key ? 'selected' : ''} ${sameDate(date, today) ? 'today' : ''}`} onClick={() => setSelectedDate(key)}>
              <span>{date.getDate()}</span>
              <div className="calendarTasks calendarTasksDesktop">
                {dayTasks.slice(0, 3).map((task) => (
                  <span key={task.id} className={`calendarTask ${STATUS_META[task.status]?.className || 'status'}`}>{task.client || '미입력'}</span>
                ))}
                {dayTasks.length > 3 && <em>+{dayTasks.length - 3}</em>}
              </div>
              <div className="calendarTasks calendarTasksMobile">
                {Object.entries(statusCounts).map(([status, count]) => (
                  <span key={status} className={`calendarDot ${STATUS_META[status]?.className || 'status'}`}>{count}</span>
                ))}
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function MonthPanel({ activeTasks, completedTasks, month, onDetail }) {
  const hasTasks = activeTasks.length > 0 || completedTasks.length > 0

  return (
    <section className="card weekCard">
      <div className="cardHeader"><div><LayoutDashboard size={20} /><h2>{month.getMonth() + 1}월 일정</h2></div></div>
      <div className="weekList">
        {!hasTasks && <div className="empty">이번 달 일정이 없어요.</div>}
        {activeTasks.map((task) => <TaskMini key={task.id} task={task} onClick={() => onDetail(task)} />)}
        {completedTasks.length > 0 && (
          <div className="completedTaskGroup">
            <div className="completedTaskDivider">완료된 일정</div>
            {completedTasks.map((task) => <TaskMini key={task.id} task={task} onClick={() => onDetail(task)} completed />)}
          </div>
        )}
      </div>
    </section>
  )
}

function TaskMini({ task, onClick, completed = false }) {
  return (
    <article className={completed ? "taskMini completedTaskMini" : "taskMini"}>
      <button className="taskMiniInfo" onClick={onClick}>
        <div><strong>{formatDate(task.due_date)}</strong><span>{task.client || '클라이언트 미입력'}</span></div>
        <StatusBadge status={task.status} />
      </button>
      <div className="taskMiniActions">
        <button className="miniDetailButton" onClick={onClick}>상세 보기</button>
      </div>
    </article>
  )
}


function TaskDetailModal({ task, isAdmin, onClose, onEdit, onDelete }) {
  return (
    <div className="modalBackdrop" onMouseDown={onClose}>
      <div className="modal detailModal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modalHeader"><h2>{task.client || '클라이언트 미입력'}</h2><button type="button" onClick={onClose}>닫기</button></div>
        <div className="detailTop">
          <StatusBadge status={task.status} />
          <span className={task.designer_paid ? 'paidText detailPay' : 'unpaidText detailPay'}>{task.designer_paid ? '디자이너 정산 완료' : '디자이너 정산 미완료'}</span>
        </div>
        <div className="detailGrid">
          <DetailItem label="옵션" value={task.option_name || '-'} />
          <DetailItem label="판매처" value={task.settlement_platform || '-'} />
          <DetailItem label="추가옵션" value={task.extra_options || '-'} />
          <DetailItem label="마감일" value={formatDate(task.due_date)} />
          <DetailItem label="금액" value={currency(task.price)} />
          <DetailItem label="디자이너 실 정산금액" value={currency(task.designer_fee)} />
        </div>
        {task.notes && <div className="detailNote"><span>비고</span><p>{task.notes}</p></div>}
        <div className="detailActions">
          {isAdmin && <button type="button" onClick={() => onEdit(task)}><Pencil size={16} />수정하기</button>}
          {isAdmin && <button type="button" className="dangerButton" onClick={() => onDelete(task)}><Trash2 size={16} />삭제하기</button>}
        </div>
      </div>
    </div>
  )
}

function DetailItem({ label, value }) {
  return <div className="detailItem"><span>{label}</span><strong>{value}</strong></div>
}

function TaskSection({ title, tasks, isAdmin, onEdit, onDelete, onQuickUpdate }) {
  return (
    <section className="card taskSection">
      <div className="cardHeader"><div><CheckCircle2 size={20} /><h2>{title}</h2></div></div>
      <div className="taskList">
        {tasks.length === 0 && <div className="empty">표시할 작업이 없어요.</div>}
        {tasks.map((task) => <TaskCard key={task.id} task={task} isAdmin={isAdmin} onEdit={onEdit} onDelete={onDelete} onQuickUpdate={onQuickUpdate} />)}
      </div>
    </section>
  )
}

function TaskCard({ task, isAdmin, onEdit, onDelete, onQuickUpdate }) {
  return (
    <article className="taskCard">
      <div className="taskMain">
        <div className="taskTitleLine">
          <h3>{task.client || '클라이언트 미입력'}</h3>
          <StatusBadge status={task.status} />
        </div>
        <div className="taskMeta">
          <span>옵션: {task.option_name || '-'}</span>
          <span>판매처: {task.settlement_platform || '-'}</span>
          <span>추가옵션: {task.extra_options || '-'}</span>
          <span>마감: {formatDate(task.due_date)}</span>
        </div>
        <div className="taskMoney">
          <span>금액 {currency(task.price)}</span>
          <span>디자이너 정산 {currency(task.designer_fee)}</span>
          <span className={task.designer_paid ? 'paidText' : 'unpaidText'}>{task.designer_paid ? '정산 완료' : '정산 미완료'}</span>
        </div>
        {task.notes && <p>{task.notes}</p>}
      </div>
      {isAdmin && <div className="taskActions"><select value={task.status} onChange={(e) => onQuickUpdate(task, { status: e.target.value })}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select><label className="checkLine"><input type="checkbox" checked={task.designer_paid} onChange={(e) => onQuickUpdate(task, { designer_paid: e.target.checked })} />정산 완료</label><button onClick={() => onEdit(task)}><Pencil size={16} /></button><button className="danger" onClick={() => onDelete(task)}><Trash2 size={16} /></button></div>}
    </article>
  )
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || { className: 'status' }
  return <span className={meta.className}>{status}</span>
}

function TaskModal({ task, onClose, onSave, busy }) {
  const [values, setValues] = useState(() => ({
    ...EMPTY_TASK,
    ...(task || {}),
    settlement_platform: task?.settlement_platform || '그 외'
  }))

  // 기존 저장액은 최초 진입 시 유지. 신규 작업은 자동 계산.
  const [feeMode, setFeeMode] = useState(task ? 'stored' : 'ratio')
  const baseDesignerFee = Number(WORK_OPTIONS[values.option_name] || 0)
  const automaticMode = feeMode === 'ratio' || feeMode === 'fixed'
  const payout = PLATFORM_PAYOUT[values.settlement_platform] ?? 100

  function setValue(name, value) {
    setValues((prev) => ({ ...prev, [name]: value }))
  }

  function updatePricing(name, value) {
    // 기존 완료 건은 금액을 자동으로 변경하지 않음. 직접 선택 시에만 재계산.
    const nextMode = feeMode === 'stored' && !values.designer_paid ? 'ratio' : feeMode
    if (nextMode !== feeMode) setFeeMode(nextMode)
    setValues((prev) => {
      const next = { ...prev, [name]: value }
      if (!prev.designer_paid && (nextMode === 'ratio' || nextMode === 'fixed')) {
        next.designer_fee = getDesignerSettlement(next.option_name, next.settlement_platform, next.price, nextMode)
      }
      return next
    })
  }

  function changeFeeMode(mode) {
    setFeeMode(mode)
    if (mode === 'stored') {
      setValue('designer_fee', task?.designer_fee ?? '')
    } else if (mode === 'ratio' || mode === 'fixed') {
      setValues(prev => ({ ...prev, designer_fee: getDesignerSettlement(prev.option_name, prev.settlement_platform, prev.price, mode) }))
    }
  }

  function submit(event) {
    event.preventDefault()
    onSave(values)
  }

  return (
    <div className="modalBackdrop" onMouseDown={onClose}>
      <form className="modal" onSubmit={submit} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modalHeader"><h2>{task ? '작업 수정' : '작업 등록'}</h2><button type="button" onClick={onClose}>닫기</button></div>
        <div className="formGrid">
          <Field label="클라이언트"><input value={values.client || ''} onChange={(e) => setValue('client', e.target.value)} required /></Field>
          <Field label="옵션">
            <select value={values.option_name || ''} onChange={(e) => updatePricing('option_name', e.target.value)}>
              <option value="">옵션 선택</option>
              {task?.option_name && !WORK_OPTIONS[task.option_name] && <option value={task.option_name}>{task.option_name} (기존값)</option>}
              {Object.keys(WORK_OPTIONS).map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </Field>
          <Field label="판매처">
            <select value={values.settlement_platform || '그 외'} onChange={(e) => updatePricing('settlement_platform', e.target.value)}>
              {SETTLEMENT_PLATFORMS.map((platform) => <option key={platform} value={platform}>{platform}</option>)}
            </select>
          </Field>
          <Field label="추가옵션"><input value={values.extra_options || ''} onChange={(e) => setValue('extra_options', e.target.value)} /></Field>
          <Field label="작업 상태"><select value={values.status || '입금 대기'} onChange={(e) => setValue('status', e.target.value)}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select></Field>
          <Field label="마감일"><input type="date" value={values.due_date || ''} onChange={(e) => setValue('due_date', e.target.value)} /></Field>
          <Field label="총 결제 금액"><input type="number" value={values.price || ''} onChange={(e) => updatePricing('price', e.target.value)} min="0" /></Field>
          <Field label="정산 계산 방식">
            <select value={feeMode} onChange={(e) => changeFeeMode(e.target.value)}>
              {task && <option value="stored">기존 저장액 유지</option>}
              <option value="ratio">총 결제 금액의 {DESIGNER_SHARE}% 자동 계산</option>
              <option value="fixed">옵션별 기본 정산액 자동 계산</option>
              <option value="manual">직접 입력</option>
            </select>
          </Field>
          <Field label="디자이너 실 정산금액">
            <input type="number" value={values.designer_fee ?? ''} onChange={(e) => { setFeeMode('manual'); setValue('designer_fee', e.target.value) }} min="0" step="1" />
            <small className="fieldHint">
              {automaticMode
                ? `${feeMode === 'ratio' && Number(values.price) > 0 ? `총액 × ${DESIGNER_SHARE}%` : `옵션 기준 ${currency(baseDesignerFee)}`} · ${payout === 100 ? '수수료 없음' : `판매처 수수료 ${100 - payout}% 차감`} · 100원 단위 올림${values.designer_paid ? ' (정산 완료 건: 자동 갱신 중지)' : ''}`
                : feeMode === 'stored' ? '저장된 정산액을 유지해요. 미정산 건의 총액·옵션·판매처를 변경하면 자동 계산돼요.' : '입력한 금액을 그대로 저장해요.'}
            </small>
          </Field>
          <label className="formCheck"><input type="checkbox" checked={Boolean(values.designer_paid)} onChange={(e) => setValue('designer_paid', e.target.checked)} />디자이너 정산 완료</label>
          <Field label="비고" wide><textarea value={values.notes || ''} onChange={(e) => setValue('notes', e.target.value)} rows="4" /></Field>
        </div>
        <div className="modalActions"><button type="button" className="ghostButton" onClick={onClose}>취소</button><button disabled={busy}><Save size={17} />저장</button></div>
      </form>
    </div>
  )
}

function Field({ label, children, wide }) {
  return <label className={wide ? 'field wide' : 'field'}><span>{label}</span>{children}</label>
}

createRoot(document.getElementById('root')).render(<App />)
