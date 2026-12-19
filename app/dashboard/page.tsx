'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, CreditCard, PieChart, TrendingUp, Trash2, Wallet } from 'lucide-react'
import { Doughnut, Line } from 'react-chartjs-2'
import '@/lib/chartjs-register'

import { HolographicCard } from '@/components/dashboard/HolographicUI'
import { Button } from '@/components/ui/button'
import FinanceLoader from '@/components/ui/FinanceLoader'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/contexts/ThemeContext'
import {
  createExpense,
  createLoan,
  createRecurringEntry,
  deleteExpense,
  deleteLoan,
  getDashboardCharts,
  getDashboardFinancialScore,
  getExpenses,
  getFinancialSummary,
  getLoans,
  recordLoanPayment,
  updateExpense,
  updateIncome,
  type ExpenseItem,
  type FinancialSummary,
  type LoanItem
} from '@/lib/financial-client'

function getToday(): string {
  return new Date().toISOString().slice(0, 10)
}

const OVERVIEW_DRAFT_EXPENSE_ID = 'overview-draft-expense'

function buildDraftExpense(): ExpenseItem {
  return {
    id: OVERVIEW_DRAFT_EXPENSE_ID,
    user_id: '',
    amount: 0,
    category: 'General',
    description: 'Expense entry',
    date: getToday(),
    created_at: '',
    updated_at: ''
  }
}

const DEFAULT_SUMMARY: FinancialSummary = {
  total_income: 0,
  total_expenses: 0,
  monthly_loan_payments: 0,
  remaining_balance: 0,
  expense_ratio: 0,
  debt_to_income_ratio: 0,
  total_loan_balance: 0,
  loans_count: 0,
  expenses_count: 0,
  financial_health_score: 0
}

export default function DashboardOverviewPage() {
  const { user, guestUser, isGuest, loading: authLoading } = useAuth()
  const { resolvedTheme } = useTheme()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState<FinancialSummary>(DEFAULT_SUMMARY)
  const [dashboardScore, setDashboardScore] = useState<{ score: number; grade: string }>({
    score: 0,
    grade: 'F'
  })
  const [dashboardCharts, setDashboardCharts] = useState<{
    expenseByCategory: Array<{ name: string; value: number }>
    monthlyTrend: Array<{ month: string; expenses: number; income: number; loanPayments: number; net: number }>
    cashflowBreakdown: Array<{ name: string; value: number }>
  }>({
    expenseByCategory: [],
    monthlyTrend: [],
    cashflowBreakdown: []
  })
  const [expenses, setExpenses] = useState<ExpenseItem[]>([])
  const [loans, setLoans] = useState<LoanItem[]>([])

  const [expenseEditId, setExpenseEditId] = useState<string | null>(null)
  const [expenseAmount, setExpenseAmount] = useState('0')
  const [expenseEditing, setExpenseEditing] = useState<ExpenseItem | null>(null)
  const [showRecurringForm, setShowRecurringForm] = useState(false)
  const [recurringAmount, setRecurringAmount] = useState('')

  const [incomeEditing, setIncomeEditing] = useState(false)
  const [incomeAmount, setIncomeAmount] = useState('0')

  const [paymentAmount, setPaymentAmount] = useState('')
  const [lastPayment, setLastPayment] = useState<number | null>(null)

  const loadData = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      if (!user && isGuest) {
        setSummary(DEFAULT_SUMMARY)
        setExpenses([])
        setLoans([])
        setDashboardScore({ score: 0, grade: 'F' })
        setDashboardCharts({ expenseByCategory: [], monthlyTrend: [], cashflowBreakdown: [] })
        return
      }

      const [summaryData, expenseData, loanData, scoreData, chartsData] = await Promise.all([
        getFinancialSummary(),
        getExpenses(),
        getLoans(),
        getDashboardFinancialScore(),
        getDashboardCharts()
      ])

      setSummary(summaryData)
      setExpenses(expenseData.expenses)
      setLoans(loanData.loans)
      setIncomeAmount(String(summaryData.total_income))
      setDashboardScore({
        score: scoreData.score,
        grade: scoreData.grade
      })
      setDashboardCharts(chartsData.charts)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load dashboard data')
    } finally {
      setLoading(false)
    }
  }, [isGuest, user])

  useEffect(() => {
    if (authLoading) return
    void loadData()
  }, [authLoading, loadData])

  async function handleDeleteExpense(id: string) {
    try {
      await deleteExpense(id)
      await loadData()
    } catch (delError) {
      setError(delError instanceof Error ? delError.message : 'Failed to delete expense')
    }
  }

  async function handleDeleteLoan(id: string) {
    try {
      await deleteLoan(id)
      await loadData()
    } catch (delError) {
      setError(delError instanceof Error ? delError.message : 'Failed to delete loan')
    }
  }

  function handleStartEditExpense(expense: ExpenseItem) {
    setShowRecurringForm(false)
    setExpenseEditId(expense.id)
    setExpenseEditing(expense)
    setExpenseAmount(String(expense.amount))
  }

  async function handleSaveExpenseEdit() {
    if (!expenseEditing) return
    const parsedAmount = Number(expenseAmount)
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Enter a valid amount')
      return
    }

    setError('')
    try {
      const input = {
        amount: parsedAmount,
        category: expenseEditing.category,
        description: expenseEditing.description ?? undefined,
        date: expenseEditing.date || getToday()
      }
      const saved =
        expenseEditing.id === OVERVIEW_DRAFT_EXPENSE_ID
          ? await createExpense(input)
          : await updateExpense(expenseEditing.id, input)
      setExpenses((current) => {
        const exists = current.some((expense) => expense.id === saved.id)
        if (!exists) {
          return [saved, ...current]
        }
        return current.map((expense) => (expense.id === saved.id ? saved : expense))
      })
      setExpenseEditId(null)
      setExpenseEditing(null)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save expense')
    }
  }

  async function handleSaveRecurringEntry() {
    const parsedAmount = Number(recurringAmount)
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Enter a valid amount')
      return
    }

    setError('')
    try {
      const expense = await createRecurringEntry({ amount: parsedAmount, date: getToday() })
      setExpenses((current) => [expense, ...current.filter((item) => item.id !== expense.id)])
      setShowRecurringForm(false)
      setRecurringAmount('')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save recurring entry')
    }
  }

  async function handleSaveIncome() {
    const parsedAmount = Number(incomeAmount)
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Enter a valid amount')
      return
    }

    setError('')
    try {
      const profile = await updateIncome(parsedAmount)
      setSummary((current) => ({ ...current, total_income: profile.monthly_income }))
      setIncomeAmount(String(profile.monthly_income))
      setIncomeEditing(false)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save income')
    }
  }

  async function handleRecordPayment() {
    const parsedAmount = Number(paymentAmount)
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid payment amount')
      return
    }

    setError('')
    try {
      let target = loans[0]
      let baseLoans = loans
      if (!target) {
        const created = await createLoan({
          loan_name: 'Student Loan',
          loan_amount: 5000,
          interest_rate: 5,
          monthly_payment: 100
        })
        target = created
        baseLoans = [created]
        setLoans(baseLoans)
      }

      const updated = await recordLoanPayment(target.id, parsedAmount)
      setLoans((current) => {
        const source = current.length > 0 ? current : baseLoans
        return source.map((loan) => (loan.id === updated.id ? updated : loan))
      })
      setLastPayment(parsedAmount)
      setPaymentAmount('')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to record payment')
    }
  }

  const cashFlowChartData = useMemo(() => {
    if (dashboardCharts.cashflowBreakdown.length > 0) {
      const breakdownMap = new Map(dashboardCharts.cashflowBreakdown.map((item) => [item.name, item.value]))
      const expensesValue = Number(breakdownMap.get('Expenses') ?? 0)
      const loanPaymentsValue = Number(breakdownMap.get('Loan Payments') ?? 0)
      const remainingValue = Number(breakdownMap.get('Remaining') ?? 0)
      return {
        labels: ['Expenses', 'Loan Payments', 'Remaining'],
        datasets: [
          {
            data: [expensesValue, loanPaymentsValue, Math.max(remainingValue, 0)],
            backgroundColor: ['rgba(239, 68, 68, 0.75)', 'rgba(245, 158, 11, 0.75)', 'rgba(16, 185, 129, 0.8)'],
            borderColor: ['rgba(239, 68, 68, 1)', 'rgba(245, 158, 11, 1)', 'rgba(16, 185, 129, 1)'],
            borderWidth: 1
          }
        ]
      }
    }

    const remaining = Math.max(summary.remaining_balance, 0)
    return {
      labels: ['Expenses', 'Loan Payments', 'Remaining'],
      datasets: [
        {
          data: [summary.total_expenses, summary.monthly_loan_payments, remaining],
          backgroundColor: ['rgba(239, 68, 68, 0.75)', 'rgba(245, 158, 11, 0.75)', 'rgba(16, 185, 129, 0.8)'],
          borderColor: ['rgba(239, 68, 68, 1)', 'rgba(245, 158, 11, 1)', 'rgba(16, 185, 129, 1)'],
          borderWidth: 1
        }
      ]
    }
  }, [dashboardCharts.cashflowBreakdown, summary.monthly_loan_payments, summary.remaining_balance, summary.total_expenses])

  const projectionChartData = useMemo(() => {
    if (dashboardCharts.monthlyTrend.length > 0) {
      return {
        labels: dashboardCharts.monthlyTrend.map((item) => item.month),
        datasets: [
          {
            label: 'Projected Net Balance',
            data: dashboardCharts.monthlyTrend.map((item) => item.net),
            borderColor: 'rgba(34, 211, 238, 1)',
            backgroundColor: 'rgba(34, 211, 238, 0.2)',
            fill: true,
            tension: 0.35
          }
        ]
      }
    }

    const monthlyNet = summary.remaining_balance
    const points = Array.from({ length: 6 }, (_, index) => Math.round(monthlyNet * (index + 1)))

    return {
      labels: ['Month 1', 'Month 2', 'Month 3', 'Month 4', 'Month 5', 'Month 6'],
      datasets: [
        {
          label: 'Projected Net Balance',
          data: points,
          borderColor: 'rgba(34, 211, 238, 1)',
          backgroundColor: 'rgba(34, 211, 238, 0.2)',
          fill: true,
          tension: 0.35
        }
      ]
    }
  }, [dashboardCharts.monthlyTrend, summary.remaining_balance])

  const displayName = useMemo(() => {
    if (guestUser?.name) return guestUser.name
    if (user?.email) return user.email.split('@')[0]
    return 'Student'
  }, [guestUser?.name, user?.email])

  const overviewExpenses = useMemo(() => {
    return expenses.length > 0 ? expenses : [buildDraftExpense()]
  }, [expenses])

  if (authLoading || loading) {
    return <FinanceLoader />
  }

  const chartLabelColor = resolvedTheme === 'dark' ? '#e2e8f0' : '#334155'
  const chartGridColor = resolvedTheme === 'dark' ? 'rgba(148, 163, 184, 0.18)' : 'rgba(148, 163, 184, 0.12)'

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200/90 bg-white/80 px-4 py-4 shadow-xs dark:border-slate-800/80 dark:bg-slate-950/50 sm:px-5 sm:py-5">
        <p className="text-xs uppercase tracking-[0.28em] font-semibold text-cyan-600 dark:text-cyan-300/80">Dashboard</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-4xl">Welcome, {displayName}</h1>
      </section>

      {error ? (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-rose-700 dark:text-rose-200">{error}</div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <HolographicCard>
          <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <Wallet className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
            Total Income
          </p>
          <p className="mt-2 break-words text-3xl font-semibold text-slate-900 dark:text-white sm:text-4xl">${summary.total_income.toLocaleString()}</p>
          <Link
            href="/dashboard/income"
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-cyan-600 hover:text-cyan-700 dark:text-cyan-300 dark:hover:text-cyan-200"
          >
            Manage income
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </HolographicCard>

        <HolographicCard>
          <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <PieChart className="h-4 w-4 text-rose-500 dark:text-rose-300" />
            Total Expenses
          </p>
          <p className="mt-2 break-words text-3xl font-semibold text-slate-900 dark:text-white sm:text-4xl">${summary.total_expenses.toLocaleString()}</p>
          <Link
            href="/dashboard/expenses"
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-cyan-600 hover:text-cyan-700 dark:text-cyan-300 dark:hover:text-cyan-200"
          >
            Manage expenses
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </HolographicCard>

        <HolographicCard>
          <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <CreditCard className="h-4 w-4 text-amber-500 dark:text-amber-300" />
            Loan Balance
          </p>
          <p className="mt-2 break-words text-3xl font-semibold text-slate-900 dark:text-white sm:text-4xl">${summary.total_loan_balance.toLocaleString()}</p>
          <Link
            href="/dashboard/loans"
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-cyan-600 hover:text-cyan-700 dark:text-cyan-300 dark:hover:text-cyan-200"
          >
            Record loan payment
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </HolographicCard>

        <HolographicCard>
          <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />
            Health Score
          </p>
          <p className="mt-2 break-words text-3xl font-semibold text-slate-900 dark:text-white sm:text-4xl">{dashboardScore.score}/100</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">Grade {dashboardScore.grade}</p>
        </HolographicCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <HolographicCard>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Expense Entries</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Edit the latest entry or add a recurring charge.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => {
                setExpenseEditId(null)
                setExpenseEditing(null)
                setShowRecurringForm(true)
              }}
            >
              Add recurring entry
            </Button>
          </div>

          {showRecurringForm ? (
            <div className="mt-4 rounded-xl border border-slate-200/90 bg-white/70 p-4 dark:border-slate-700/60 dark:bg-slate-900/60">
              <Label htmlFor="overview-recurring-amount" className="text-slate-700 dark:text-slate-200">
                Amount
              </Label>
              <Input
                id="overview-recurring-amount"
                type="number"
                min="0"
                step="0.01"
                value={recurringAmount}
                onChange={(event) => setRecurringAmount(event.target.value)}
                className="mt-2 border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="mt-3 flex gap-2">
                <Button type="button" onClick={() => void handleSaveRecurringEntry()}>
                  Save
                </Button>
              </div>
            </div>
          ) : null}

          <div className="mt-4 max-h-80 space-y-3 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700 scrollbar-track-transparent">
            {overviewExpenses.map((expense, index) => (
                <div
                  key={expense.id}
                  className="rounded-xl border border-slate-200/90 bg-white/70 p-4 dark:border-slate-700/60 dark:bg-slate-900/60"
                >
                  {expenseEditId === expense.id ? (
                    <div>
                      <Label htmlFor="overview-expense-amount" className="text-slate-700 dark:text-slate-200">
                        Amount
                      </Label>
                      <Input
                        id="overview-expense-amount"
                        type="number"
                        min="0"
                        step="0.01"
                        value={expenseAmount}
                        onChange={(event) => setExpenseAmount(event.target.value)}
                        className="mt-2 border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
                      />
                      <div className="mt-3 flex gap-2">
                        <Button type="button" onClick={() => void handleSaveExpenseEdit()}>
                          Save
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">{expense.category}</p>
                        <p className="text-sm text-slate-600 dark:text-slate-300">${expense.amount.toLocaleString()}</p>
                        {expense.description ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">{expense.description}</p>
                        ) : null}
                        <p className="text-xs text-slate-400">{expense.date}</p>
                      </div>
                      {index === 0 ? (
                        <Button type="button" variant="outline" onClick={() => handleStartEditExpense(expense)}>
                          Edit
                        </Button>
                      ) : null}
                    </div>
                  )}
                </div>
              ))
            }
          </div>
        </HolographicCard>

        <HolographicCard>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Monthly Income</h2>
              <p className="mt-1 text-3xl font-semibold text-slate-900 dark:text-white">
                ${summary.total_income.toLocaleString()}
              </p>
            </div>
            {!incomeEditing ? (
              <Button type="button" variant="outline" onClick={() => setIncomeEditing(true)}>
                Edit income
              </Button>
            ) : null}
          </div>

          {incomeEditing ? (
            <div className="mt-4 rounded-xl border border-slate-200/90 bg-white/70 p-4 dark:border-slate-700/60 dark:bg-slate-900/60">
              <Label htmlFor="overview-income-amount" className="text-slate-700 dark:text-slate-200">
                Amount
              </Label>
              <Input
                id="overview-income-amount"
                type="number"
                min="0"
                step="0.01"
                value={incomeAmount}
                onChange={(event) => setIncomeAmount(event.target.value)}
                className="mt-2 border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="mt-3 flex gap-2">
                <Button type="button" onClick={() => void handleSaveIncome()}>
                  Save
                </Button>
              </div>
            </div>
          ) : null}
        </HolographicCard>
      </div>

      <HolographicCard>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Loan Balances</h2>
        <div className="mt-4 space-y-3">
          {loans.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No loans recorded yet.</p>
          ) : (
            loans.map((loan) => (
              <div
                key={loan.id}
                className="rounded-xl border border-slate-200/90 bg-white/70 p-4 dark:border-slate-700/60 dark:bg-slate-900/60"
              >
                <p className="font-medium text-slate-900 dark:text-slate-100">{loan.loan_name}</p>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Balance: ${loan.remaining_balance.toLocaleString()}
                </p>
                <p className="text-xs text-slate-400">
                  Min payment: ${loan.minimum_payment.toLocaleString()}
                </p>
              </div>
            ))
          )}
        </div>

        <div className="mt-5 rounded-xl border border-slate-200/90 bg-white/70 p-4 dark:border-slate-700/60 dark:bg-slate-900/60">
          <Label htmlFor="overview-loan-payment" className="text-slate-700 dark:text-slate-200">
            Payment
          </Label>
          <Input
            id="overview-loan-payment"
            type="number"
            min="0"
            step="0.01"
            value={paymentAmount}
            onChange={(event) => setPaymentAmount(event.target.value)}
            className="mt-2 border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="mt-3">
            <Button type="button" onClick={() => void handleRecordPayment()}>
              Record payment
            </Button>
          </div>
          {lastPayment !== null ? (
            <p className="mt-3 text-sm font-medium text-emerald-600 dark:text-emerald-300">
              Payment recorded: ${lastPayment.toLocaleString()}
            </p>
          ) : null}
        </div>
      </HolographicCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <HolographicCard>
          <h3 className="mb-4 text-xl font-semibold text-slate-900 dark:text-white">Monthly Cash Flow Mix</h3>
          <div className="h-64 sm:h-72">
            <Doughnut
              data={cashFlowChartData}
              options={{
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    labels: { color: chartLabelColor }
                  }
                }
              }}
            />
          </div>
        </HolographicCard>

        <HolographicCard>
          <h3 className="mb-4 text-xl font-semibold text-slate-900 dark:text-white">6-Month Projection</h3>
          <div className="h-64 sm:h-72">
            <Line
              data={projectionChartData}
              options={{
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    labels: { color: chartLabelColor }
                  }
                },
                scales: {
                  x: {
                    ticks: { color: chartLabelColor },
                    grid: { color: chartGridColor }
                  },
                  y: {
                    ticks: {
                      color: chartLabelColor,
                      callback: (value) => `$${value.toLocaleString()}`
                    },
                    grid: { color: chartGridColor }
                  }
                }
              }}
            />
          </div>
        </HolographicCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <HolographicCard>
          <h3 className="mb-3 text-lg font-semibold text-slate-900 dark:text-white">Recent Expenses</h3>
          <div className="max-h-80 space-y-3 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700 scrollbar-track-transparent">
            {expenses.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No expenses logged yet.</p>
            ) : (
              expenses.slice(0, 10).map((expense) => (
                <div
                  key={expense.id}
                  className="group flex items-start justify-between gap-2 rounded-xl border border-slate-200/90 bg-white/70 p-3 shadow-2xs dark:border-slate-700/60 dark:bg-slate-900/60"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{expense.category}</p>
                    <p className="text-sm text-slate-600 dark:text-slate-300">${expense.amount.toLocaleString()}</p>
                    {expense.description ? <p className="break-words text-xs text-slate-500">{expense.description}</p> : null}
                    <p className="text-xs text-slate-400">{expense.date}</p>
                  </div>
                  <button
                    onClick={() => void handleDeleteExpense(expense.id)}
                    className="shrink-0 rounded-md p-1.5 text-slate-400 opacity-100 transition-colors hover:bg-rose-500/10 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400 sm:opacity-0 sm:group-hover:opacity-100"
                    title="Delete expense"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </HolographicCard>

        <HolographicCard>
          <h3 className="mb-3 text-lg font-semibold text-slate-900 dark:text-white">Loan Snapshot</h3>
          <div className="max-h-80 space-y-3 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700 scrollbar-track-transparent">
            {loans.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No loans recorded yet.</p>
            ) : (
              loans.slice(0, 10).map((loan) => (
                <div
                  key={loan.id}
                  className="group flex items-start justify-between gap-2 rounded-xl border border-slate-200/90 bg-white/70 p-3 shadow-2xs dark:border-slate-700/60 dark:bg-slate-900/60"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{loan.loan_name}</p>
                    <p className="text-sm text-slate-600 dark:text-slate-300">Balance: ${loan.remaining_balance.toLocaleString()}</p>
                    <p className="text-xs text-slate-400">Min payment: ${loan.minimum_payment.toLocaleString()}</p>
                  </div>
                  <button
                    onClick={() => void handleDeleteLoan(loan.id)}
                    className="shrink-0 rounded-md p-1.5 text-slate-400 opacity-100 transition-colors hover:bg-rose-500/10 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400 sm:opacity-0 sm:group-hover:opacity-100"
                    title="Delete loan"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </HolographicCard>
      </div>
    </div>
  )
}
