import { MerchantLayout } from "../../components/MerchantLayout";
import toast from "react-hot-toast";
import {
  OrderTable,
  type OrderItem,
} from "../../components/merchant/orders/OrderTable";
import { OrderDetailModal } from "../../components/merchant/orders/OrderDetailModal";
import { useEffect, useRef, useState } from "react";
import { api } from "../../config/api";

export const OrdersPage: React.FC = () => {
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState<OrderItem | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [trackingInput, setTrackingInput] = useState("");
  const latestRequest = useRef(0);
  const activeFilterStatus = useRef(filterStatus);
  const ordersRef = useRef<OrderItem[]>([]);
  const completedOrderVersions = useRef(new Map<number, number>());
  const statusUpdateSequence = useRef(new Map<number, number>());
  const pendingStatusUpdates = useRef(0);

  useEffect(() => {
    fetchOrders(filterStatus);
  }, [filterStatus]);

  const fetchOrders = async (requestedFilter = activeFilterStatus.current) => {
    const requestId = ++latestRequest.current;
    const versionsAtStart = new Map(completedOrderVersions.current);
    const isCurrentRequest = () =>
      requestId === latestRequest.current &&
      requestedFilter === activeFilterStatus.current;
    setLoading(true);
    setLoadError(false);
    setOrders([]);

    try {
      const url =
        requestedFilter !== "all"
          ? `/api/orders/merchant?status=${requestedFilter}`
          : "/api/orders/merchant";
      const res = await api.get(url);
      if (!res.data?.success || !Array.isArray(res.data.orders)) {
        throw new Error("Unable to load orders");
      }
      if (isCurrentRequest()) {
        const currentOrders = new Map(
          ordersRef.current.map((order) => [order.id, order]),
        );
        const fetchedOrderIds = new Set<number>();
        const matchesFilter = (order: OrderItem) =>
          requestedFilter === "all" || order.order_status === requestedFilter;
        const mergedOrders = res.data.orders.flatMap(
          (fetchedOrder: OrderItem) => {
            fetchedOrderIds.add(fetchedOrder.id);
            const changedAfterFetchStarted =
              completedOrderVersions.current.get(fetchedOrder.id) !==
              versionsAtStart.get(fetchedOrder.id);
            if (!changedAfterFetchStarted) return [fetchedOrder];

            const currentOrder = currentOrders.get(fetchedOrder.id);
            return currentOrder && matchesFilter(currentOrder)
              ? [currentOrder]
              : [];
          },
        );

        for (const currentOrder of ordersRef.current) {
          const changedAfterFetchStarted =
            completedOrderVersions.current.get(currentOrder.id) !==
            versionsAtStart.get(currentOrder.id);
          if (
            changedAfterFetchStarted &&
            !fetchedOrderIds.has(currentOrder.id) &&
            matchesFilter(currentOrder)
          ) {
            mergedOrders.push(currentOrder);
          }
        }

        ordersRef.current = mergedOrders;
        setOrders(mergedOrders);
      }
    } catch (err) {
      console.error(err);
      if (isCurrentRequest()) setLoadError(true);
    } finally {
      if (isCurrentRequest()) setLoading(false);
    }
  };

  const handleFilterChange = (status: string) => {
    activeFilterStatus.current = status;
    setFilterStatus(status);
  };

  const handleUpdateOrder = async (
    orderId: number,
    status: string,
    tracking?: string,
    payment?: string,
  ) => {
    const currentOrder = ordersRef.current.find(
      (order) => order.id === orderId,
    );
    if (!currentOrder) return;

    const sequence = (statusUpdateSequence.current.get(orderId) || 0) + 1;
    statusUpdateSequence.current.set(orderId, sequence);
    const optimisticOrder = {
      ...currentOrder,
      order_status: status,
      ...(tracking !== undefined && { tracking_number: tracking }),
      ...(payment !== undefined && { payment_status: payment }),
    };
    ordersRef.current = ordersRef.current.map((order) =>
      order.id === orderId ? optimisticOrder : order,
    );
    setOrders(ordersRef.current);
    setSelectedOrder((current) =>
      current?.id === orderId ? optimisticOrder : current,
    );

    pendingStatusUpdates.current += 1;
    setUpdatingStatus(true);
    try {
      let expectedStatus = currentOrder.order_status;
      let response: {
        data: { success: boolean; order: OrderItem };
      } | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          response = await api.patch(`/api/orders/merchant/${orderId}/status`, {
            order_status: status,
            expected_order_status: expectedStatus,
            ...(tracking !== undefined && { tracking_number: tracking }),
            ...(payment !== undefined && { payment_status: payment }),
          });
          break;
        } catch (err: any) {
          if (
            statusUpdateSequence.current.get(orderId) !== sequence ||
            err.response?.status !== 409 ||
            !err.response.data.currentOrder?.order_status ||
            attempt === 2
          ) {
            throw err;
          }
          expectedStatus = err.response.data.currentOrder.order_status;
        }
      }

      if (!response) throw new Error("Unable to update order status");
      if (response.data.success) {
        toast.success("Order status updated!");
        completedOrderVersions.current.set(
          orderId,
          (completedOrderVersions.current.get(orderId) || 0) + 1,
        );
        if (statusUpdateSequence.current.get(orderId) === sequence) {
          ordersRef.current = ordersRef.current.map((order) =>
            order.id === orderId ? response.data.order : order,
          );
          setOrders(ordersRef.current);
          setSelectedOrder((current) =>
            current?.id === orderId ? response.data.order : current,
          );
        }
      }
    } catch (err: any) {
      if (statusUpdateSequence.current.get(orderId) === sequence) {
        toast.error(err.response?.data?.message || "Failed to update order");
        fetchOrders(activeFilterStatus.current);
      }
    } finally {
      pendingStatusUpdates.current = Math.max(
        0,
        pendingStatusUpdates.current - 1,
      );
      setUpdatingStatus(pendingStatusUpdates.current > 0);
    }
  };

  return (
    <MerchantLayout>
      <div className="space-y-7 font-sans">
        <h1 className="text-xl sm:text-2xl text-neutral-900 mt-10">
          Orders & Fulfillment
        </h1>
        <OrderTable
          orders={orders}
          loading={loading}
          loadError={loadError}
          onRetry={() => fetchOrders(activeFilterStatus.current)}
          filterStatus={filterStatus}
          onFilterChange={handleFilterChange}
          onUpdateOrderStatus={(id, status) => handleUpdateOrder(id, status)}
          onOpenDetails={(o) => {
            setSelectedOrder(o);
            setTrackingInput(o.tracking_number || "");
          }}
        />
        <OrderDetailModal
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          trackingInput={trackingInput}
          onTrackingInputChange={setTrackingInput}
          onUpdateOrder={handleUpdateOrder}
          updatingStatus={updatingStatus}
        />
      </div>
    </MerchantLayout>
  );
};
