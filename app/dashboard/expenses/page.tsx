'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import { HolographicCard } from '@/components/dashboard/HolographicUI'
import { Button } from '@/components/ui/button'
import FinanceLoader from '@/components/ui/FinanceLoader'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import {
  createExpense,
  createRecurringEntry,
  getExpenses,
  updateExpense,
  type ExpenseItem
} from '@/lib/financial-client'

const DRAFT_EXPENSE_ID = 'draft-expense'

function getToday(): string {
  return new Date().toISOString().slice(0, 10)
}

function buildDraftExpense(): ExpenseItem {
  return {
    id: DRAFT_EXPENSE_ID,
    user_id: '',
    amount: 0,
    category: 'General',
    description: 'Expense entry',
    date: getToday(),
    created_at: '',
    updated_at: ''
  }
}

export default function DashboardExpensesPage() {
  const { user, isGuest, loading: authLoading } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [expenses, setExpenses] = useState<ExpenseItem[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [amount, setAmount] = useState('0')
  const [editingExpense, setEditingExpense] = useState<ExpenseItem>(buildDraftExpense)
  const [showRecurringForm, setShowRecurringForm] = useState(false)
  const [recurringAmount, setRecurringAmount] = useState('')

  const loadData = useCallback(async () => {
    if (!user || isGuest) {
      setExpenses([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    try {
      const data = await getExpenses()
      setExpenses(data.expenses)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load expenses')
    } finally {
      setLoading(false)
    }
  }, [isGuest, user])

  useEffect(() => {
    if (authLoading) return
    void loadData()
  }, [authLoading, loadData])

  const visibleExpenses = useMemo(() => {
    return expenses.length > 0 ? expenses : [buildDraftExpense()]
  }, [expenses])

  function handleEdit(expense: ExpenseItem) {
    setShowRecurringForm(false)
    setEditingId(expense.id)
    setEditingExpense(expense)
    setAmount(String(expense.amount))
  }

  async function handleSaveExpense() {
    const parsedAmount = Number(amount)

    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Enter a valid amount')
      return
    }

    setError('')

    try {
      const input = {
        amount: parsedAmount,
        category: editingExpense.category,
        description: editingExpense.description ?? undefined,
        date: editingExpense.date || getToday()
      }

      const savedExpense =
        editingId === DRAFT_EXPENSE_ID
          ? await createExpense(input)
          : await updateExpense(editingId ?? DRAFT_EXPENSE_ID, input)

      setExpenses((currentExpenses) => {
        if (editingId === DRAFT_EXPENSE_ID || currentExpenses.length === 0) {
          return [savedExpense, ...currentExpenses.filter((expense) => expense.id !== savedExpense.id)]
        }

        return currentExpenses.map((expense) => (expense.id === savedExpense.id ? savedExpense : expense))
      })
      setEditingId(null)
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
      setExpenses((currentExpenses) => [expense, ...currentExpenses.filter((item) => item.id !== expense.id)])
      setShowRecurringForm(false)
      setRecurringAmount('')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save recurring entry')
    }
  }

  if (authLoading || loading) {
    return <FinanceLoader />
  }

  return (
    <div className="space-y-6">
      <HolographicCard>
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-cyan-600 dark:text-cyan-300/80">
          Ledger
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          Expenses
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Track one-time and recurring spending in the same ledger.
        </p>
      </HolographicCard>

      {error ? (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-rose-700 dark:text-rose-200">
          {error}
        </div>
      ) : null}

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
              setEditingId(null)
              setShowRecurringForm(true)
            }}
          >
            Add recurring entry
          </Button>
        </div>

        {showRecurringForm ? (
          <div className="mt-4 rounded-xl border border-slate-200/90 bg-white/70 p-4 dark:border-slate-700/60 dark:bg-slate-900/60">
            <Label htmlFor="recurring-amount" className="text-slate-700 dark:text-slate-200">
              Amount
            </Label>
            <Input
              id="recurring-amount"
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

        <div className="mt-4 space-y-3">
          {visibleExpenses.map((expense, index) => (
            <div
              key={expense.id}
              className="rounded-xl border border-slate-200/90 bg-white/70 p-4 dark:border-slate-700/60 dark:bg-slate-900/60"
            >
              {editingId === expense.id ? (
                <div>
                  <Label htmlFor="expense-amount" className="text-slate-700 dark:text-slate-200">
                    Amount
                  </Label>
                  <Input
                    id="expense-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    className="mt-2 border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="mt-3 flex gap-2">
                    <Button type="button" onClick={() => void handleSaveExpense()}>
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
                    <Button type="button" variant="outline" onClick={() => handleEdit(expense)}>
                      Edit
                    </Button>
                  ) : null}
                </div>
              )}
            </div>
          ))}
        </div>
      </HolographicCard>
    </div>
  )
}
