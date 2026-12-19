import type { Order, Product } from '../../types/bakery';
import { formatCurrency } from '../../bakeBoxLogic';
import { getStatusStyle } from './adminUtils';
import { CustomerStorageCard } from './CustomerStorageCard';

interface DashboardViewProps {
  products: Product[];
  orders: Order[];
  currencySymbol: string;
  onOpenOrders: () => void;
  onOpenProducts: () => void;
  onOrdersChanged?: () => Promise<void> | void;
}

export function DashboardView({
  products,
  orders,
  currencySymbol,
  onOpenOrders,
  onOpenProducts,
  onOrdersChanged,
}: DashboardViewProps) {
  const totalProducts = products.length;
  const availableCount = products.filter(
    (product) => product.isAvailable !== false && product.isVisibleInMenu !== false
  ).length;
  const unavailableCount = totalProducts - availableCount;
  const pendingOrders = orders.filter((order) => order.status === 'Pending').length;
  const totalRevenue = orders.reduce((sum, order) => sum + (Number(order.total) || 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-[#3D1F16]">Bakery Overview</h1>
        <p className="text-sm text-[#6B5E55]">
          Live snapshot of your menu inventory and customer orders.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Products', value: totalProducts, sub: `${availableCount} active on menu` },
          { label: 'Unavailable / Hidden', value: unavailableCount, sub: 'Out of stock or hidden' },
          {
            label: 'Orders (72h)',
            value: orders.length,
            sub: `${pendingOrders} pending review`,
          },
          {
            label: 'Order Value',
            value: formatCurrency(totalRevenue, currencySymbol),
            sub: 'Across retained orders',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-[#F9F6F1] border border-[#E2D7C8] p-5 rounded-xl">
            <p className="text-xs font-bold uppercase tracking-wider text-[#8C6D58]">{kpi.label}</p>
            <p className="font-heading text-2xl sm:text-3xl font-extrabold text-[#3D1F16] mt-1 tabular-nums">
              {kpi.value}
            </p>
            <p className="text-xs text-[#6B5E55] mt-1">{kpi.sub}</p>
          </div>
        ))}
      </div>

      <CustomerStorageCard onOrdersChanged={onOrdersChanged} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-base font-bold text-[#3D1F16]">Recent Orders</h2>
            <button
              type="button"
              onClick={onOpenOrders}
              className="text-xs font-bold text-[#6E4A3A] hover:underline"
            >
              Manage All →
            </button>
          </div>

          {orders.length === 0 ? (
            <p className="text-xs text-[#6B5E55]">
              No orders in the retention window. New WhatsApp orders appear here automatically.
            </p>
          ) : (
            <div className="divide-y divide-[#E5DACB]">
              {orders.slice(0, 5).map((order) => (
                <div
                  key={order.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-bold text-[#3D1F16]">
                      {order.customerName}
                    </p>
                    <p className="text-xs text-[#6B5E55]">
                      {order.type} • {order.fulfillment} • {order.items.length} item(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-[#3D1F16] tabular-nums">
                      {formatCurrency(order.total, currencySymbol)}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusStyle(
                        order.status
                      )}`}
                    >
                      {order.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-[#F9F6F1] border border-[#E2D7C8] rounded-xl p-5 space-y-4">
          <h2 className="font-heading text-base font-bold text-[#3D1F16]">Stock Watch</h2>
          <div className="space-y-3">
            {products.filter((product) => product.isAvailable === false).length === 0 ? (
              <p className="text-xs text-[#6B5E55]">All menu items are currently in stock.</p>
            ) : (
              products
                .filter((product) => product.isAvailable === false)
                .map((product) => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#EFE8DE]"
                  >
                    <span className="text-xs font-semibold text-[#3D1F16] truncate">
                      {product.name}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-stone-200 text-stone-700 shrink-0">
                      Out of Stock
                    </span>
                  </div>
                ))
            )}
          </div>
          <button
            type="button"
            onClick={onOpenProducts}
            className="w-full py-2.5 rounded-full bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-xs font-bold uppercase tracking-wider"
          >
            Manage Products
          </button>
        </div>
      </div>
    </div>
  );
}
