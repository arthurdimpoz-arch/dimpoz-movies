"use client"

import type React from "react"

import { useState } from "react"
import { useAuth } from "@/lib/auth-context"
import { useSubscription, SUBSCRIPTION_PLANS } from "@/lib/subscription-context"
import { database } from "@/lib/firebase"
import { ref, set } from "firebase/database"
import { Check, X, Smartphone, Sparkles } from "lucide-react"

interface SubscriptionModalProps {
  isOpen: boolean
  onClose: () => void
}

async function callAPI(endpoint: string, bodyData: any) {
  const url = `https://lucky-sun-a4fc.globalnexussystem-tech.workers.dev${endpoint}`
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(bodyData),
  })
  return response.json()
}

async function checkRequestStatus(internalReference: string) {
  const url = `https://lucky-sun-a4fc.globalnexussystem-tech.workers.dev/api/request-status?internal_reference=${internalReference}`
  const response = await fetch(url)
  return response.json()
}

export default function SubscriptionModal({ isOpen, onClose }: SubscriptionModalProps) {
  const { user } = useAuth()
  const { refreshSubscription } = useSubscription()
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null)
  const [phoneNumber, setPhoneNumber] = useState("")
  const [paymentProvider, setPaymentProvider] = useState<"mtn" | "airtel" | "">("")
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [statusMessage, setStatusMessage] = useState("")

  if (!isOpen) return null

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !selectedPlan || !paymentProvider) return

    setProcessing(true)
    setError("")
    setSuccess("")
    setStatusMessage("")

    try {
      const plan = SUBSCRIPTION_PLANS.find((p) => p.id === selectedPlan)
      if (!plan) throw new Error("Invalid plan selected")

      let formattedPhone = phoneNumber.trim()
      if (formattedPhone.startsWith("0")) {
        formattedPhone = "+256" + formattedPhone.substring(1)
      } else if (!formattedPhone.startsWith("+")) {
        formattedPhone = "+256" + formattedPhone
      }

      if (!formattedPhone.match(/^\+256[37]\d{8}$/)) {
        throw new Error("Please enter a valid Ugandan phone number (e.g., 0771234567)")
      }

      setStatusMessage("Initiating payment...")

      const paymentResponse = await callAPI("/api/deposit", {
        msisdn: formattedPhone,
        amount: plan.price,
        description: `DIMPOZ MOVIES ${plan.name} Subscription`,
      })

      if (!paymentResponse.success) {
        throw new Error(paymentResponse.message || paymentResponse.error || "Payment request failed")
      }

      const internalReference = paymentResponse.relworx?.internal_reference
      const customerReference = paymentResponse.reference

      if (!internalReference) {
        throw new Error("Payment request incomplete")
      }

      setStatusMessage("Check your phone and enter PIN...")

      let attempts = 0
      const maxAttempts = 30

      const checkStatus = async (): Promise<any> => {
        attempts++
        setStatusMessage(`Confirming payment... (${attempts}/${maxAttempts})`)

        const statusResponse = await checkRequestStatus(internalReference)

        if (
          statusResponse.success === true &&
          statusResponse.relworx?.status === "success" &&
          statusResponse.relworx?.message?.includes("completed successfully")
        ) {
          return statusResponse.relworx
        }

        if (statusResponse.relworx?.request_status === "failed" || statusResponse.relworx?.status === "failed") {
          throw new Error(statusResponse.relworx?.message || "Payment failed")
        }

        if (attempts >= maxAttempts) {
          throw new Error("Payment timeout")
        }

        await new Promise((resolve) => setTimeout(resolve, 3000))
        return checkStatus()
      }

      const paymentResult = await checkStatus()

      if (paymentResult) {
        const startDate = new Date()
        const endDate = new Date()
        endDate.setDate(endDate.getDate() + plan.days)

        const subscriptionData = {
          planId: plan.id,
          planName: plan.name,
          amount: plan.price,
          phoneNumber: formattedPhone,
          paymentProvider: paymentProvider,
          paymentReference: customerReference,
          internalReference: internalReference,
          customerReference: paymentResult.customer_reference || customerReference,
          providerTransactionId: paymentResult.provider_transaction_id || "",
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          active: true,
          createdAt: new Date().toISOString(),
        }

        await set(ref(database, `subscriptions/${user.uid}`), subscriptionData)

        const transactionRef = ref(database, `wallet/transactions/${Date.now()}`)
        await set(transactionRef, {
          type: "subscription",
          userId: user.uid,
          userName: user.email || "Unknown",
          amount: plan.price,
          planName: plan.name,
          paymentReference: customerReference,
          internalReference: internalReference,
          providerTransactionId: paymentResult.provider_transaction_id || "",
          timestamp: new Date().toISOString(),
        })

        await refreshSubscription()

        setSuccess(`Payment successful! Subscribed to ${plan.name}`)
        setTimeout(() => {
          onClose()
        }, 2000)
      }
    } catch (err: any) {
      setError(err.message || "Payment failed")
      setStatusMessage("")
    } finally {
      setProcessing(false)
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-md z-50 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl relative animate-in fade-in zoom-in duration-200 my-4 border border-blue-500/20"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-800/80 hover:bg-slate-700 flex items-center justify-center transition shadow-lg backdrop-blur-sm border border-slate-700/50"
        >
          <X className="w-4 h-4 text-white" />
        </button>

        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 bg-gradient-to-br from-blue-500 to-blue-600 rounded-2xl mb-3 shadow-lg shadow-blue-500/30">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">Subscribe to DIMPOZ MOVIES</h2>
          <p className="text-slate-400 text-sm">Unlock unlimited streaming and downloads</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const isSelected = selectedPlan === plan.id
            const isPopular = plan.id === "1week"

            return (
              <button
                key={plan.id}
                onClick={() => setSelectedPlan(plan.id)}
                className={`relative p-4 rounded-xl border-2 transition-all ${
                  isSelected
                    ? "border-blue-500 bg-blue-500/10 shadow-lg shadow-blue-500/20 scale-105"
                    : "border-slate-700 bg-slate-800/50 hover:border-slate-600 hover:bg-slate-800"
                }`}
              >
                {isPopular && (
                  <div className="absolute -top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-gradient-to-r from-yellow-400 to-yellow-500 text-slate-900 text-[10px] font-bold rounded-full shadow-md">
                    Popular
                  </div>
                )}

                <h3 className="text-sm font-bold text-white mb-2">{plan.name}</h3>
                <div className="flex items-baseline justify-center gap-1 mb-3">
                  <span className="text-xs text-slate-400">UGX</span>
                  <span className="text-lg font-bold text-white">{plan.price.toLocaleString()}</span>
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Check className="w-3 h-3 text-green-400" />
                    <span>Unlimited</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Check className="w-3 h-3 text-green-400" />
                    <span>Downloads</span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        {selectedPlan && (
          <div className="bg-gradient-to-br from-slate-800/80 to-slate-800/50 rounded-xl p-5 border border-slate-700/50 backdrop-blur-sm">
            <form onSubmit={handleSubscribe} className="space-y-4">
              <div>
                <label className="block text-white font-semibold mb-3 text-sm flex items-center gap-2">
                  <Smartphone className="w-4 h-4" />
                  Payment Provider
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentProvider("mtn")}
                    className={`p-3 rounded-xl border-2 transition-all ${
                      paymentProvider === "mtn"
                        ? "border-blue-500 bg-blue-500/10 shadow-lg shadow-blue-500/20"
                        : "border-slate-600 bg-slate-800 hover:border-slate-500"
                    }`}
                  >
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-16 h-16 bg-white rounded-xl flex items-center justify-center shadow-lg p-2">
                        <img
                          src="https://momodeveloper.mtn.com/content/mtnmomoLogo.svg"
                          alt="MTN Mobile Money"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <span className="text-white text-xs font-semibold">MTN Money</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentProvider("airtel")}
                    className={`p-3 rounded-xl border-2 transition-all ${
                      paymentProvider === "airtel"
                        ? "border-blue-500 bg-blue-500/10 shadow-lg shadow-blue-500/20"
                        : "border-slate-600 bg-slate-800 hover:border-slate-500"
                    }`}
                  >
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-16 h-16 bg-white rounded-xl flex items-center justify-center shadow-lg p-2">
                        <img
                          src="https://images.seeklogo.com/logo-png/52/1/airtel-money-tanzania-logo-png_seeklogo-527192.png"
                          alt="Airtel Money"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <span className="text-white text-xs font-semibold">Airtel Money</span>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-white font-semibold mb-2 text-sm">Phone Number</label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="0771234567"
                  className="w-full px-4 py-3 bg-slate-800 border border-slate-600 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition text-sm"
                  required
                />
              </div>

              {statusMessage && (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-3 backdrop-blur-sm">
                  <p className="text-blue-400 text-sm flex items-center gap-2">
                    <span className="w-2 h-2 bg-blue-400 rounded-full animate-pulse" />
                    {statusMessage}
                  </p>
                </div>
              )}

              {error && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 backdrop-blur-sm">
                  <p className="text-red-400 text-sm">{error}</p>
                </div>
              )}

              {success && (
                <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-3 backdrop-blur-sm">
                  <p className="text-green-400 text-sm flex items-center gap-2">
                    <Check className="w-4 h-4" />
                    {success}
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={processing || !phoneNumber || !paymentProvider}
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white rounded-xl font-bold transition disabled:opacity-50 disabled:cursor-not-allowed text-sm shadow-lg shadow-blue-600/30"
              >
                {processing
                  ? "Processing..."
                  : `Pay UGX ${SUBSCRIPTION_PLANS.find((p) => p.id === selectedPlan)?.price.toLocaleString()}`}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  )
}
