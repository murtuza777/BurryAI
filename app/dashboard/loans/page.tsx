'use client'

import { useCallback, useEffect, useState } from 'react'

import { HolographicCard } from '@/components/dashboard/HolographicUI'
import { Button } from '@/components/ui/button'
import FinanceLoader from '@/components/ui/FinanceLoader'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import { getLoans, createLoan, recordLoanPayment, type LoanItem } from '@/lib/financial-client'

export default function DashboardLoansPage() {
  const { user, isGuest, loading: authLoading } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loans, setLoans] = useState<LoanItem[]>([])
  const [paymentAmount, setPaymentAmount] = useState('')
  const [lastPayment, setLastPayment] = useState<number | null>(null)

  const loadData = useCallback(async () => {
    if (!user || isGuest) {
      setLoans([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    try {
      const data = await getLoans()
      setLoans(data.loans)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load loans')
    } finally {
      setLoading(false)
    }
  }, [isGuest, user])

  useEffect(() => {
    if (authLoading) return
    void loadData()
  }, [authLoading, loadData])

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
          Loans
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Record payments against your loans to keep balances up to date.
        </p>
      </HolographicCard>

      {error ? (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-rose-700 dark:text-rose-200">
          {error}
        </div>
      ) : null}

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
          <Label htmlFor="loan-payment" className="text-slate-700 dark:text-slate-200">
            Payment
          </Label>
          <Input
            id="loan-payment"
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
    </div>
  )
}
