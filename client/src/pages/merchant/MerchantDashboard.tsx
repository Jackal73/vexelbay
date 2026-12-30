import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { MerchantLayout } from "../../components/MerchantLayout";
import {
  DollarSign,
  ShoppingBag,
  TrendingUp,
  Package,
  AlertTriangle,
  ExternalLink,
  ArrowUpRight,
  Plus,
  RefreshCw,
} from "lucide-react";
import { Spinner } from "../../components/common/Spinner";
import { api } from "../../config/api";

interface MerchantAnalytics {
  totalRevenue: number;
  totalOrders: number;
  pendingOrders: number;
  avgOrderValue: number;
  totalProducts: number;
  lowStockCount: number;
  recentOrders: Array<{
    id: number;
    order_number: string;
    customer_name: string;
    total: number | string;
    payment_status: string | null;
    order_status: string | null;
    created_at: string;
  }>;
}

const isMerchantAnalytics = (value: unknown): value is MerchantAnalytics => {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  return (
    [
      "totalRevenue",
      "totalOrders",
      "pendingOrders",
      "avgOrderValue",
      "totalProducts",
      "lowStockCount",
    ].every(
      (key) => typeof data[key] === "number" && Number.isFinite(data[key]),
    ) && Array.isArray(data.recentOrders)
  );
};

export const MerchantDashboard: React.FC = () => {
  const { store } = useAuth();
  const [analytics, setAnalytics] = useState<MerchantAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .get("/api/analytics/merchant")
      .then((res) => {
        if (
          res.data?.success !== true ||
          !isMerchantAnalytics(res.data.analytics)
        ) {
          throw new Error("Invalid analytics response");
        }
        if (active) {
          setAnalytics(res.data.analytics);
        }
      })
      .catch((requestError) => {
        console.error("Failed to load merchant analytics:", requestError);
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  if (loading) {
    return (
      <MerchantLayout>
        <Spinner padded />
      </MerchantLayout>
    );
  }

  if (error || !analytics) {
    return (
      <MerchantLayout>
        <div role="alert" className="mt-10 space-y-3">
          <h1 className="text-xl text-neutral-900">Unable to load dashboard</h1>
          <p className="text-sm text-neutral-600">
            Your analytics could not be loaded. Please try again.
          </p>
          <button
            type="button"
            onClick={() => {
              setError(false);
              setLoading(true);
              setAttempt((previous) => previous + 1);
            }}
            className="inline-flex items-center gap-2 rounded-md bg-neutral-900 px-4 py-2 text-sm text-white hover:bg-black"
          >
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </MerchantLayout>
    );
  }

  return (
    <MerchantLayout>
      <div className="space-y-7">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h1 className="text-xl sm:text-2xl text-neutral-900 mt-10">
            Merchant Dashboard
          </h1>

          {store && (
            <div className="flex items-center gap-2.5">
              <Link
                to="/merchant/products"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-full transition cursor-pointer shadow-xs shadow-emerald-700/20"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Product</span>
              </Link>
              <Link
                to={`/store/${store.slug}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-neutral-50 border border-neutral-200 text-neutral-700 text-xs font-medium rounded-full transition"
              >
                <span>View Storefront</span>
                <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
              </Link>
            </div>
          )}
        </div>

        {/* Metrics Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Revenue */}
          <div className="bg-white p-5 rounded-3xl border border-neutral-200/80">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider">
                Total Sales
              </span>
              <div className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-700">
                <DollarSign className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-semibold font-mono text-neutral-900 mt-2">
              ${analytics.totalRevenue.toFixed(2)}
            </p>
            <span className="text-[10px] text-neutral-400 mt-1 block">
              From paid transactions
            </span>
          </div>

          {/* Total Orders */}
          <div className="bg-white p-5 rounded-3xl border border-neutral-200/80">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider">
                Total Orders
              </span>
              <div className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-700">
                <ShoppingBag className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-semibold font-mono text-neutral-900 mt-2">
              {analytics.totalOrders}
            </p>
            <span className="text-[10px] text-amber-600 mt-1 block font-medium">
              {analytics.pendingOrders} awaiting fulfillment
            </span>
          </div>

          {/* Average Order Value */}
          <div className="bg-white p-5 rounded-3xl border border-neutral-200/80">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider">
                Avg Order
              </span>
              <div className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-700">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-semibold font-mono text-neutral-900 mt-2">
              ${analytics.avgOrderValue.toFixed(2)}
            </p>
            <span className="text-[10px] text-neutral-400 mt-1 block">
              Per checkout order
            </span>
          </div>

          {/* Catalog & Inventory */}
          <div className="bg-white p-5 rounded-3xl border border-neutral-200/80">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-neutral-400 uppercase tracking-wider">
                Products
              </span>
              <div className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-700">
                <Package className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-semibold font-mono text-neutral-900 mt-2">
              {analytics.totalProducts}
            </p>
            <span className="text-[10px] text-neutral-500 mt-1 block">
              {analytics.lowStockCount > 0 ? (
                <span className="text-rose-600 font-medium flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />{" "}
                  {analytics.lowStockCount} low stock
                </span>
              ) : (
                "Inventory healthy"
              )}
            </span>
          </div>
        </div>

        {/* Recent Orders Section */}
        <div className="bg-white rounded-3xl border border-neutral-200/80 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-neutral-100 flex items-center justify-between">
            <h2 className="font-medium text-neutral-900">Recent Orders</h2>
            <Link
              to="/merchant/orders"
              className="text-xs font-medium text-neutral-700 hover:text-black flex items-center gap-1 transition"
            >
              <span>View All</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {analytics.recentOrders.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50/70 text-neutral-400 font-medium border-b border-neutral-100">
                  <tr>
                    <th className="p-3.5 pl-6">Order</th>
                    <th className="p-3.5">Customer</th>
                    <th className="p-3.5">Total</th>
                    <th className="p-3.5">Payment</th>
                    <th className="p-3.5">Fulfillment</th>
                    <th className="p-3.5 pr-6 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {analytics.recentOrders.map((o) => (
                    <tr
                      key={o.id}
                      className="hover:bg-neutral-50/50 transition"
                    >
                      <td className="p-3.5 pl-6 font-mono font-medium text-neutral-900">
                        {o.order_number}
                      </td>
                      <td className="p-3.5 text-neutral-700">
                        {o.customer_name}
                      </td>
                      <td className="p-3.5 font-mono font-medium text-neutral-900">
                        ${Number(o.total).toFixed(2)}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase border ${
                            o.payment_status === "paid"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                        >
                          {o.payment_status}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase bg-neutral-100 text-neutral-700 border border-neutral-200">
                          {o.order_status}
                        </span>
                      </td>
                      <td className="p-3.5 pr-6 text-right text-neutral-400 text-[11px] font-mono">
                        {new Date(o.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center text-xs text-neutral-400 font-mono">
              No orders placed yet. Share your store link to start receiving
              orders!
            </div>
          )}
        </div>
      </div>
    </MerchantLayout>
  );
};
