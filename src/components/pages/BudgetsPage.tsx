import { useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { useTripLedger } from '@/context/TripLedgerContext';
import { formatCurrency, formatMajorInput, getCurrencyConfig, toMinorUnits } from '@/lib/currency';

export function BudgetsPage({ embedded = false }: { embedded?: boolean }) {
  const {
    activeTrip,
    activeSummary,
    updateTrip,
    updateCategoryBudget,
    addCategory,
    pushToast,
  } = useTripLedger();

  const [newCatName, setNewCatName] = useState('');
  const [newCatBudget, setNewCatBudget] = useState('');

  if (!activeTrip || !activeSummary) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-[var(--muted-foreground)]">
          Select or create a trip to manage budgets.
        </CardContent>
      </Card>
    );
  }

  const c = activeTrip.currency;
  const cfg = getCurrencyConfig(c);
  const isReadOnly = activeTrip.readOnly;
  const remainingOverall = activeTrip.estimatedBudgetMinor - activeSummary.totalExpensesMinor;

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    addCategory(
      activeTrip.id,
      newCatName.trim(),
      toMinorUnits(newCatBudget || '0', cfg.decimals)
    );
    setNewCatName('');
    setNewCatBudget('');
    pushToast({ title: 'Custom category added', variant: 'success' });
  };

  return (
    <div className="space-y-5">
      {!embedded && (
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Budget Management
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Track overall trip spending limits and per-category allocations.
          </p>
        </div>
      )}

      {/* Overall Budget Summary */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Overall Trip Budget</CardTitle>
            {activeSummary.isOverBudget ? (
              <Badge variant="danger">
                <AlertTriangle className="h-3 w-3" />
                Over Budget
              </Badge>
            ) : (
              <Badge variant="default">On Track</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-[var(--muted)]/60 p-3">
              <p className="text-xs text-[var(--muted-foreground)]">Planned Budget</p>
              <p className="font-display text-lg font-extrabold tabular-nums mt-0.5">
                {formatCurrency(activeTrip.estimatedBudgetMinor, c)}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--muted)]/60 p-3">
              <p className="text-xs text-[var(--muted-foreground)]">Actual Expenses</p>
              <p className="font-display text-lg font-extrabold tabular-nums mt-0.5">
                {formatCurrency(activeSummary.totalExpensesMinor, c)}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--muted)]/60 p-3">
              <p className="text-xs text-[var(--muted-foreground)]">Remaining</p>
              <p
                className={`font-display text-lg font-extrabold tabular-nums mt-0.5 ${
                  remainingOverall < 0 ? 'text-red-600 dark:text-red-400' : ''
                }`}
              >
                {formatCurrency(remainingOverall, c)}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--muted)]/60 p-3">
              <p className="text-xs text-[var(--muted-foreground)]">Utilization</p>
              <p
                className={`font-display text-lg font-extrabold tabular-nums mt-0.5 ${
                  activeSummary.isOverBudget ? 'text-red-600 dark:text-red-400' : ''
                }`}
              >
                {activeSummary.budgetUtilizationPercent}%
              </p>
            </div>
          </div>

          {!isReadOnly && (
            <div className="max-w-xs">
              <Label htmlFor="overall-budget">Update Overall Trip Budget ({cfg.symbol.trim()})</Label>
              <Input
                id="overall-budget"
                type="number"
                step="0.01"
                min="0"
                defaultValue={formatMajorInput(activeTrip.estimatedBudgetMinor, cfg.decimals)}
                onBlur={(e) => {
                  const val = toMinorUnits(e.target.value || '0', cfg.decimals);
                  updateTrip(activeTrip.id, { estimatedBudgetMinor: val });
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Category Budgets */}
      <Card>
        <CardHeader>
          <CardTitle>Category Budgets</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            {activeSummary.categoryBreakdown.map((cat) => {
              const pct = Math.min(100, Math.max(0, cat.utilizationPercent));
              return (
                <div
                  key={cat.categoryId}
                  className="rounded-2xl border border-[var(--border)] p-3.5 space-y-2"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="font-semibold text-sm">{cat.categoryName}</span>
                      {cat.isOverBudget && (
                        <Badge variant="danger">
                          <AlertTriangle className="h-3 w-3" />
                          Exceeded
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span>
                        Actual:{' '}
                        <strong className="tabular-nums">
                          {formatCurrency(cat.actualMinor, c)}
                        </strong>
                      </span>
                      {cat.plannedMinor > 0 && (
                        <span
                          className={
                            cat.remainingMinor < 0
                              ? 'font-bold text-red-600 dark:text-red-400'
                              : 'text-[var(--muted-foreground)]'
                          }
                        >
                          Left: {formatCurrency(cat.remainingMinor, c)} ({cat.utilizationPercent}%)
                        </span>
                      )}
                      {!isReadOnly && (
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Limit"
                          aria-label={`${cat.categoryName} budget`}
                          className="w-24 min-h-[34px] text-right text-xs"
                          defaultValue={formatMajorInput(cat.plannedMinor, cfg.decimals)}
                          onBlur={(e) => {
                            const val = toMinorUnits(e.target.value || '0', cfg.decimals);
                            updateCategoryBudget(cat.categoryId, val);
                          }}
                        />
                      )}
                    </div>
                  </div>

                  {cat.plannedMinor > 0 && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--muted)]">
                      <div
                        className={`h-full rounded-full transition-smooth ${
                          cat.isOverBudget ? 'bg-red-500' : 'bg-[#134E3D] dark:bg-[#2D8A6B]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!isReadOnly && (
            <form
              onSubmit={handleAddCategory}
              className="flex flex-col gap-2 pt-2 sm:flex-row sm:items-end border-t border-[var(--border)]"
            >
              <div className="flex-1">
                <Label htmlFor="new-cat-name">Add Custom Category</Label>
                <Input
                  id="new-cat-name"
                  placeholder="e.g., Souvenirs"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                />
              </div>
              <div className="sm:w-36">
                <Label htmlFor="new-cat-budget">Budget ({cfg.symbol.trim()})</Label>
                <Input
                  id="new-cat-budget"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={newCatBudget}
                  onChange={(e) => setNewCatBudget(e.target.value)}
                />
              </div>
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
