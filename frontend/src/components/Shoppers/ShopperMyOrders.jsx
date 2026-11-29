import OrderWorkspace from '../orders/OrderWorkspace';

export default function ShopperMyOrders({ targetOrder }) {
  return <div className="p-4 sm:p-6"><OrderWorkspace key={targetOrder || 'all'} targetOrder={targetOrder} role="shopper" title="My Orders" /></div>;
}
