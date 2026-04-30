import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Trash2, Printer, CheckCircle } from 'lucide-react';
import { useReactToPrint } from 'react-to-print';
import PageHeader from '@/components/PageHeader';
import ConfirmDialog from '@/components/ConfirmDialog';
import BulkDeleteBar from '@/components/BulkDeleteBar';
import { initDB, getDB } from '@/lib/db';
import { formatCurrency, formatDate, removeLeadingZeros, forceRepaintAfterRender } from '@/lib/utils';
import { useSettings } from '@/hooks/useSettings';
import { useMultiSelect } from '@/hooks/useMultiSelect';
import { useBusiness } from '@/contexts/BusinessContext';

const paymentMethods = ['Cash', 'Card', 'Other'];

export default function Sales() {
  const { activeBusiness } = useBusiness();
  const [products, setProducts] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [students, setStudents] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState([]);
  const [discount, setDiscount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showStudentDropdown, setShowStudentDropdown] = useState(false);
  const [amountPaying, setAmountPaying] = useState('');
  const [studentBalance, setStudentBalance] = useState(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptSale, setReceiptSale] = useState(null);
  const [receiptStudent, setReceiptStudent] = useState(null);
  const [receiptAmountPaid, setReceiptAmountPaid] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [salesList, setSalesList] = useState([]);
  const [fromDate, setFromDate] = useState(() => new Date(new Date().setDate(new Date().getDate() - 30)).toISOString().substring(0, 10));
  const [toDate, setToDate] = useState(() => new Date().toISOString().substring(0, 10));
  const { selectedIds: selectedSalesIds, isSelected: isSalesSelected, toggleOne: toggleSaleOne, toggleAll: toggleSalesAll, clearSelection: clearSalesSelection, isAllSelected: isAllSalesSelected, selectedCount: selectedSalesCount } = useMultiSelect(salesList);
  const [viewSale, setViewSale] = useState(null);
  const [returningSale, setReturningSale] = useState(null);
  const receiptRef = useRef(null);
  const salesReportRef = useRef(null);
  const barcodeRef = useRef(null);
  const [barcodeValue, setBarcodeValue] = useState('');
  const [scanFeedback, setScanFeedback] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmReturnSale, setConfirmReturnSale] = useState(false);
  const [confirmFreeSale, setConfirmFreeSale] = useState(false);
  const [returnSuccessMessage, setReturnSuccessMessage] = useState(null);
  const [returnAlreadyProcessedMessage, setReturnAlreadyProcessedMessage] = useState(null);
  const settings = useSettings();
  const currency = settings?.currency ?? 'Rs';

  useEffect(() => {
    const load = async () => {
      await initDB(activeBusiness);
      const currentDB = getDB(activeBusiness);
      const [productData, inventoryData, studentData, customerData, salesData] = await Promise.all([
        currentDB.products.toArray(),
        currentDB.inventory.toArray(),
        currentDB.students.toArray(),
        currentDB.customers.toArray(),
        currentDB.sales.toArray()
      ]);
      setProducts(productData);
      setInventory(inventoryData);
      setStudents(studentData);
      setCustomers(customerData);
      loadSalesList(salesData, studentData, customerData);
    };
    load();
  }, [activeBusiness]);

  const loadSalesList = async (salesData, studentData, customerData = []) => {
    const filtered = salesData
      .filter((s) => {
        const d = new Date(s.date);
        const localDateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return localDateStr >= fromDate && localDateStr <= toDate;
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .map((sale) => {
        // For general business, use students; for others, use customers
        let customerName = 'Walk-in';
        if (sale.studentId) {
          if (activeBusiness === 'general') {
            customerName = studentData.find((s) => s.id === sale.studentId)?.name ?? 'Walk-in';
          } else {
            customerName = customerData.find((c) => c.id === sale.studentId)?.name ?? 'Walk-in';
          }
        }
        return {
          ...sale,
          studentName: customerName,
        };
      });
    setSalesList(filtered);
  };

  const searchResults = useMemo(() => {
    const term = searchQuery.toLowerCase();
    return products.filter((product) => product.name.toLowerCase().includes(term) || product.barcode.toLowerCase().includes(term));
  }, [products, searchQuery]);

  const studentResults = useMemo(() => {
    if (!studentSearch || studentSearch.length < 1) return [];
    const q = studentSearch.toLowerCase();
    return students.filter(s =>
      s.name.toLowerCase().includes(q) ||
      s.rollNumber.toLowerCase().includes(q) ||
      s.fatherName.toLowerCase().includes(q)
    ).slice(0, 5);
  }, [studentSearch, students]);

  const customerResults = useMemo(() => {
    if (!studentSearch || studentSearch.length < 1) return [];
    const q = studentSearch.toLowerCase();
    return customers.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      (c.email && c.email.toLowerCase().includes(q))
    ).slice(0, 5);
  }, [studentSearch, customers]);

  useEffect(() => {
    const loadBalance = async () => {
      if (!selectedStudent?.id) {
        setStudentBalance(null);
        return;
      }
      const currentDB = getDB(activeBusiness);
      // For general business use studentLedger, for others use customerLedger
      const ledgerTable = activeBusiness === 'general' ? currentDB.studentLedger : currentDB.customerLedger;
      const idField = activeBusiness === 'general' ? 'studentId' : 'customerId';
      const ledger = await ledgerTable.where(idField).equals(selectedStudent.id).toArray();
      // Match StudentDetail calculation: count 'charge' and 'purchase' as charged, 'payment' as paid
      const charged = ledger
        .filter(e => e.type === 'charge' || e.type === 'purchase')
        .reduce((sum, e) => sum + e.amount, 0);
      const paid = ledger
        .filter(e => e.type === 'payment' || e.type === 'payment_reversal')
        .reduce((sum, e) => sum + e.amount, 0);
      setStudentBalance({ charged, paid, balance: charged - paid });
    };
    loadBalance();
  }, [selectedStudent?.id, activeBusiness]);

  // Auto-refresh sales list when date filters change
  useEffect(() => {
    const refreshSalesList = async () => {
      const currentDB = getDB(activeBusiness);
      const [salesData, studentData, customerData] = await Promise.all([
        currentDB.sales.toArray(),
        currentDB.students.toArray(),
        currentDB.customers.toArray()
      ]);
      loadSalesList(salesData, studentData, customerData);
    };
    refreshSalesList();
  }, [fromDate, toDate, activeBusiness]);

  const addToCart = (product) => {
    const inventoryItem = inventory.find((item) => item.productId === product.id);
    if (!inventoryItem || inventoryItem.quantity <= 0) {
      setScanFeedback({ msg: `✗ ${product.name} is out of stock!`, type: 'error' });
      setTimeout(() => setScanFeedback(null), 3000);
      return;
    }

    const existing = cart.find((item) => item.productId === product.id);
    const nextQty = existing ? existing.qty + 1 : 1;
    if (nextQty > inventoryItem.quantity) {
      setScanFeedback({ msg: `✗ Only ${inventoryItem.quantity} in stock for ${product.name}.`, type: 'error' });
      setTimeout(() => setScanFeedback(null), 3000);
      return;
    }

    if (existing) {
      setCart((current) =>
        current.map((item) =>
          item.productId === product.id
            ? { ...item, qty: item.qty + 1, subtotal: (item.qty + 1) * item.unitPrice }
            : item
        )
      );
    } else {
      setCart((current) => [
        ...current,
        {
          productId: product.id,
          productName: product.name,
          qty: 1,
          unitPrice: product.price,
          costPrice: product.costPrice ?? 0,
          subtotal: product.price,
          expiryDate: product.expiryDate || null,
        },
      ]);
    }
    setSearchQuery('');
  };

  const handleBarcodeSearch = async (value) => {
    const barcode = value.trim();
    if (!barcode) return;

    const currentDB = getDB(activeBusiness);
    const product = await currentDB.products.where('barcode').equals(barcode).first();
    if (!product) {
      setScanFeedback({ msg: `✗ No product found for barcode: ${barcode}`, type: 'error' });
      setBarcodeValue('');
      barcodeRef.current?.focus();
      setTimeout(() => setScanFeedback(null), 3000);
      return;
    }

    const inventoryItem = await currentDB.inventory.where('productId').equals(product.id).first();
    if (inventoryItem && inventoryItem.quantity <= 0) {
      setScanFeedback({ msg: `✗ ${product.name} is out of stock!`, type: 'error' });
      setBarcodeValue('');
      barcodeRef.current?.focus();
      setTimeout(() => setScanFeedback(null), 3000);
      return;
    }

    addToCart(product);
    setScanFeedback({ msg: `✓ ${product.name} added to cart!`, type: 'success' });
    setBarcodeValue('');
    barcodeRef.current?.focus();
    setTimeout(() => setScanFeedback(null), 3000);
  };

  const handleBarcodeInput = async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      await handleBarcodeSearch(barcodeValue);
    }
  };

  const updateQty = (productId, qty) => {
    // Allow empty string or any numeric value including decimals
    if (qty === '' || qty === null || qty === undefined) {
      setCart((current) =>
        current.map((item) =>
          item.productId === productId
            ? { ...item, qty: '', subtotal: 0 }
            : item
        )
      );
      return;
    }

    const numQty = Number(qty);
    if (isNaN(numQty)) return;

    const inventoryItem = inventory.find((item) => item.productId === productId);
    if (inventoryItem && numQty > inventoryItem.quantity) {
      setScanFeedback({ msg: `✗ Cannot exceed stock of ${inventoryItem.quantity}.`, type: 'error' });
      setTimeout(() => setScanFeedback(null), 3000);
      return;
    }

    setCart((current) =>
      current.map((item) =>
        item.productId === productId
          ? { ...item, qty: numQty, subtotal: numQty * item.unitPrice }
          : item
      )
    );
  };

  const removeItem = (productId) => {
    setCart((current) => current.filter((item) => item.productId !== productId));
  };

  const subtotal = cart.reduce((acc, item) => acc + item.subtotal, 0);
  const totalAmount = Math.max(0, subtotal - (Number(discount) || 0));

  const handleConfirmFreeSale = async () => {
    setConfirmFreeSale(false);
    // Call the core sale logic (bypassing the zero check)
    await completeSaleLogic();
  };

  const completeSaleLogic = async () => {
    if (cart.length === 0) return;
    const currentDB = getDB(activeBusiness);
    const saleDate = new Date().toISOString();
    const sale = {
      items: cart,
      totalAmount,
      discount: Number(discount) || 0,
      paymentMethod: selectedStudent ? 'student_account' : paymentMethod,
      studentId: selectedStudent?.id ?? null,
      date: saleDate,
      returned: false,
    };
    const id = await currentDB.sales.add(sale);
    
    await Promise.all(
      cart.map(async (item) => {
        const inventoryItem = await currentDB.inventory.where('productId').equals(item.productId).first();
        if (inventoryItem && inventoryItem.id) {
          const updatedQuantity = Math.max(0, inventoryItem.quantity - item.qty);
          await currentDB.inventory.update(inventoryItem.id, {
            quantity: updatedQuantity,
            lastUpdated: new Date().toISOString(),
          });
        }
      })
    );

    if (selectedStudent) {
      // Use correct ledger table based on business type
      if (activeBusiness === 'general') {
        await currentDB.studentLedger.add({
          studentId: selectedStudent.id,
          type: 'charge',
          amount: totalAmount,
          description: `Purchase - Sale #${id}`,
          date: saleDate,
        });

        const parsedAmountPaying = parseFloat(amountPaying) || 0;
        // Clamp payment to not exceed the total amount owed
        const validatedAmountPaying = Math.min(parsedAmountPaying, totalAmount);
        if (validatedAmountPaying > 0) {
          await currentDB.studentLedger.add({
            studentId: selectedStudent.id,
            type: 'payment',
            amount: validatedAmountPaying,
            description: `Payment at sale #${id}`,
            date: saleDate,
          });
        }
      } else {
        await currentDB.customerLedger.add({
          customerId: selectedStudent.id,
          type: 'charge',
          amount: totalAmount,
          description: `Purchase - Sale #${id}`,
          date: saleDate,
        });

        const parsedAmountPaying2 = parseFloat(amountPaying) || 0;
        // Clamp payment to not exceed the total amount owed
        const validatedAmountPaying2 = Math.min(parsedAmountPaying2, totalAmount);
        if (validatedAmountPaying2 > 0) {
          await currentDB.customerLedger.add({
            customerId: selectedStudent.id,
            type: 'payment',
            amount: validatedAmountPaying2,
            description: `Payment at sale #${id}`,
            date: saleDate,
          });
        }
      }
    }

    const updatedInventory = await currentDB.inventory.toArray();
    setInventory(updatedInventory);

    setReceiptSale({ ...sale, id });
    setReceiptStudent(selectedStudent);
    setReceiptAmountPaid(parseFloat(amountPaying) || 0);
    setReceiptOpen(true);
    setCart([]);
    setSelectedStudent(null);
    setAmountPaying('');
    setStudentSearch('');
    setStudentBalance(null);
    setDiscount('');
    setPaymentMethod('Cash');

    // Refresh sales list
    const salesData = await currentDB.sales.toArray();
    const studentData = await currentDB.students.toArray();
    const customerData = await currentDB.customers.toArray();
    loadSalesList(salesData, studentData, customerData);
  };

  const completeSale = async () => {
    if (totalAmount === 0 && cart.length > 0) {
      setConfirmFreeSale(true);
      return;
    }
    await completeSaleLogic();
  };

  const returnSale = (sale) => {
    if (!sale || sale.returned) {
      setReturnAlreadyProcessedMessage('This sale has already been returned.');
      return;
    }
    // Set the sale to be returned and show confirmation dialog
    setReturningSale(sale);
    setConfirmReturnSale(true);
  };

  const performReturnSale = async () => {
    if (!returningSale) return;

    const sale = returningSale;
    const currentDB = getDB(activeBusiness);

    // Calculate discount ratio for proportional refund calculation
    const totalPreDiscountSubtotal = sale.items.reduce((s, i) => s + (i.subtotal || 0), 0);
    const discountRatio = totalPreDiscountSubtotal > 0 ? sale.totalAmount / totalPreDiscountSubtotal : 1;

    // Return inventory
    await Promise.all(
      sale.items.map(async (item) => {
        const inventoryItem = await currentDB.inventory.where('productId').equals(item.productId).first();
        if (inventoryItem && inventoryItem.id) {
          const newQty = Math.max(0, inventoryItem.quantity + item.qty);
          await currentDB.inventory.update(inventoryItem.id, { quantity: newQty, lastUpdated: new Date().toISOString() });
        }

        // Calculate proportional refund amount accounting for discount
        const adjustedRefundAmount = Math.round(item.subtotal * discountRatio * 100) / 100;

        await currentDB.salesReturns.add({
          originalSaleId: sale.id,
          productId: item.productId,
          productName: item.productName,
          quantity: item.qty,
          refundAmount: adjustedRefundAmount,
          reason: 'Customer return',
          refundMethod: sale.paymentMethod,
          studentId: sale.studentId || null,
          date: new Date().toISOString(),
        });
      })
    );

    if (sale.studentId) {
      // Use correct ledger table based on business type
      // Record as negative charge to properly reverse the original sale
      if (activeBusiness === 'general') {
        await currentDB.studentLedger.add({
          studentId: sale.studentId,
          type: 'charge',
          amount: -sale.totalAmount,
          description: `Return reversal for sale #${sale.id}`,
          date: new Date().toISOString(),
        });

        // Find and reverse any payment entries for this sale
        const paymentEntries = await currentDB.studentLedger
          .where('studentId')
          .equals(sale.studentId)
          .toArray();
        
        const paymentsToReverse = paymentEntries.filter(
          (entry) => entry.type === 'payment' && entry.description && entry.description.includes(`sale #${sale.id}`)
        );

        for (const payment of paymentsToReverse) {
          await currentDB.studentLedger.add({
            studentId: sale.studentId,
            type: 'payment_reversal',
            amount: -payment.amount,
            description: `Payment reversal for sale #${sale.id}`,
            date: new Date().toISOString(),
          });
        }
      } else {
        await currentDB.customerLedger.add({
          customerId: sale.studentId,
          type: 'charge',
          amount: -sale.totalAmount,
          description: `Return reversal for sale #${sale.id}`,
          date: new Date().toISOString(),
        });

        // Find and reverse any payment entries for this sale
        const paymentEntries = await currentDB.customerLedger
          .where('customerId')
          .equals(sale.studentId)
          .toArray();
        
        const paymentsToReverse = paymentEntries.filter(
          (entry) => entry.type === 'payment' && entry.description && entry.description.includes(`sale #${sale.id}`)
        );

        for (const payment of paymentsToReverse) {
          await currentDB.customerLedger.add({
            customerId: sale.studentId,
            type: 'payment_reversal',
            amount: -payment.amount,
            description: `Payment reversal for sale #${sale.id}`,
            date: new Date().toISOString(),
          });
        }
      }
    }

    await currentDB.sales.update(sale.id, { returned: true });

    // Refresh data
    const updatedInventory = await currentDB.inventory.toArray();
    const updatedSales = await currentDB.sales.toArray();
    const studentData = await currentDB.students.toArray();

    setInventory(updatedInventory);
    const customerData = await currentDB.customers.toArray();
    loadSalesList(updatedSales, studentData, customerData);

    setViewSale(null);
    setReturningSale(null);
    setConfirmReturnSale(false);
    setReturnSuccessMessage('Sale returned and inventory restored successfully.');
    
    // Clear success message after 3 seconds
    setTimeout(() => setReturnSuccessMessage(null), 3000);
  };

  const deleteSelectedSales = () => {
    if (selectedSalesCount === 0) return;
    setConfirmBulkDelete(true);
  };

  const performBulkDeleteSales = async () => {
    setConfirmBulkDelete(false);
    setIsDeleting(true);
    try {
      const currentDB = getDB(activeBusiness);
      
      // Restore inventory for each non-returned sale before deleting
      for (const saleId of selectedSalesIds) {
        const sale = salesList.find((s) => s.id === saleId);
        
        // Only restore inventory if sale has not been returned
        if (sale && sale.returned !== true && sale.items && Array.isArray(sale.items)) {
          for (const item of sale.items) {
            if (item.productId && item.qty) {
              const inventoryItem = await currentDB.inventory.where('productId').equals(item.productId).first();
              if (inventoryItem && inventoryItem.id) {
                const restoredQuantity = inventoryItem.quantity + item.qty;
                await currentDB.inventory.update(inventoryItem.id, { quantity: restoredQuantity, lastUpdated: new Date().toISOString() });
              }
            }
          }
        }
      }
      
      // Bulk delete the sales
      await currentDB.sales.bulkDelete(selectedSalesIds);
      setSalesList((prev) => prev.filter((s) => !selectedSalesIds.includes(s.id)));
      
      // Re-fetch inventory from DB and update local state
      const updatedInventory = await currentDB.inventory.toArray();
      setInventory(updatedInventory);
      
      clearSalesSelection();
      forceRepaintAfterRender();
    } catch (error) {
      console.error('Delete error:', error);
    } finally {
      setIsDeleting(false);
    }
  };

  const handlePrintReceipt = useReactToPrint({
    contentRef: receiptRef,
    documentTitle: 'Sale_Receipt',
  });

  const printReceipt = () => {
    handlePrintReceipt();
  };

  const handlePrintSalesReport = useReactToPrint({
    contentRef: salesReportRef,
    documentTitle: 'Sales_Report',
  });

  const printSalesReport = () => {
    handlePrintSalesReport();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Sales" description="POS with scanner, cart, and receipt printing" />
      <div className="grid gap-6 xl:grid-cols-[1.5fr_0.9fr]">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Search product</p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">Add items to cart</h2>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-600">
              {searchResults.length} product(s) found
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-bold text-slate-700 block mb-2">
                🔍 Scan Barcode or Search by Name
              </label>
              <div className="flex gap-2 mb-3">
                <input
                  ref={barcodeRef}
                  type="text"
                  value={barcodeValue}
                  onChange={(e) => setBarcodeValue(e.target.value)}
                  onKeyDown={handleBarcodeInput}
                  placeholder="📷 Scan barcode or type number + Enter"
                  className="flex-1 rounded-xl border-2 border-blue-200 px-4 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-500 focus:bg-white"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={async () => await handleBarcodeSearch(barcodeValue)}
                  className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
                >
                  Add
                </button>
              </div>
              {scanFeedback && (
                <div className={`px-4 py-2 rounded-xl text-sm font-medium mb-3 ${
                  scanFeedback.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
                }`}>
                  {scanFeedback.msg}
                </div>
              )}
            </div>

            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="🔤 Or search product by name..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 pl-10 text-sm text-slate-900 outline-none transition-colors focus:border-blue-500 focus:bg-white"
              />
              {searchQuery.length > 0 && searchResults.length > 0 && (
                <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                  {searchResults.map((product) => (
                    <div
                      key={product.id}
                      onMouseDown={() => addToCart(product)}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-blue-50 cursor-pointer border-b border-slate-100 last:border-0 transition-colors"
                    >
                      {product.image ? (
                        <img src={product.image} className="h-10 w-10 rounded-lg object-cover flex-shrink-0" />
                      ) : (
                        <div className="h-10 w-10 rounded-lg bg-slate-200 flex items-center justify-center flex-shrink-0">
                          <span className="text-xs text-slate-400">No img</span>
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate text-slate-900">{product.name}</p>
                        <p className="text-xs text-slate-500">
                          {formatCurrency(product.price, currency)} | Stock: {inventory.find((entry) => entry.productId === product.id)?.quantity ?? 0}
                        </p>
                      </div>
                      <span className="text-blue-600 text-xs font-semibold">+ Add</span>
                    </div>
                  ))}
                </div>
              )}
              {searchQuery.length > 0 && searchResults.length === 0 && (
                <div className="absolute top-full left-0 right-0 z-50 mt-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500 shadow-lg">
                  No products found
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-bold text-slate-900">Cart summary</p>
            <p className="mt-1 text-sm text-slate-600">Tap a product to add it to the cart.</p>
          </div>

          <div className="overflow-x-auto overflow-y-auto max-h-[58vh] rounded-xl border border-slate-200">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3">Qty</th>
                  <th className="px-4 py-3">Subtotal</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {cart.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center">
                      <div className="flex flex-col items-center text-slate-500">
                        <svg className="h-10 w-10 text-slate-300 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3v1.585a2.25 2.25 0 002.25 2.25h10.5A2.25 2.25 0 0019.5 18.835v-1.585a3 3 0 00-3-3m-6 0h6" />
                        </svg>
                        <p className="text-sm">No items in the cart</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  cart.map((item) => (
                    <tr key={item.productId} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-4 font-semibold text-slate-900">{item.productName}</td>
                      <td className="px-4 py-4 text-slate-700">{formatCurrency(item.unitPrice, currency)}</td>
                      <td className="px-4 py-4 text-slate-700">{item.expiryDate ? new Date(item.expiryDate).toLocaleDateString() : '-'}</td>
                      <td className="px-4 py-4">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.qty}
                          onChange={(event) => {
                            const val = removeLeadingZeros(event.target.value);
                            updateQty(item.productId, val === '' ? '' : Number(val));
                          }}
                          onFocus={e => e.target.select()}
                          className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-center outline-none transition-colors focus:border-blue-500"
                        />
                      </td>
                      <td className="px-4 py-4 font-semibold text-slate-900">{formatCurrency(item.subtotal, currency)}</td>
                      <td className="px-4 py-4">
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-100 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Order summary</p>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-semibold text-slate-900">{formatCurrency(subtotal, currency)}</span>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Discount (flat amount in {currency})</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={discount}
                    onChange={(event) => setDiscount(removeLeadingZeros(event.target.value))}
                    onFocus={e => e.target.select()}
                    className="w-24 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-right outline-none transition-colors focus:border-blue-500"
                  />
                </div>
                <p className="text-xs text-slate-400 mt-1">Enter amount to deduct, not percentage</p>
              </div>

              {/* Student/Customer Search */}
              <div className="mb-3">
                <label className="text-sm font-medium text-gray-700">
                  {activeBusiness === 'general' ? 'Student (optional)' : 'Customer (optional)'}
                </label>
                {selectedStudent ? (
                  <div className="mt-1 flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                    <div>
                      <p className="text-sm font-medium">{selectedStudent.name}</p>
                      {activeBusiness === 'general' ? (
                        <p className="text-xs text-gray-500">
                          Roll: {selectedStudent.rollNumber} | Father: {selectedStudent.fatherName}
                        </p>
                      ) : (
                        <p className="text-xs text-gray-500">
                          Phone: {selectedStudent.phone} {selectedStudent.email ? `| ${selectedStudent.email}` : ''}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => {
                        setSelectedStudent(null);
                        setStudentSearch('');
                        setAmountPaying('');
                        setStudentBalance(null);
                      }}
                      className="text-red-400 hover:text-red-600 text-lg leading-none ml-2"
                    >
                      ×
                    </button>
                  </div>
                ) : (
                  <div className="relative mt-1">
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={e => {
                        setStudentSearch(e.target.value);
                        setShowStudentDropdown(true);
                      }}
                      onFocus={() => setShowStudentDropdown(true)}
                      onBlur={() => setTimeout(() => setShowStudentDropdown(false), 200)}
                      placeholder={activeBusiness === 'general' ? 'Search by name or roll number...' : 'Search by name or phone...'}
                      className="w-full border rounded-lg px-3 py-2 text-sm"
                    />
                    {showStudentDropdown && activeBusiness === 'general' && studentResults && studentResults.length > 0 && (
                      <div className="absolute z-50 w-full bg-white border rounded-lg shadow-lg mt-1 max-h-48 overflow-y-auto">
                        {studentResults.map(s => (
                          <div
                            key={s.id}
                            onMouseDown={() => {
                              setSelectedStudent(s);
                              setStudentSearch('');
                              setShowStudentDropdown(false);
                            }}
                            className="px-3 py-2 hover:bg-blue-50 cursor-pointer border-b last:border-0"
                          >
                            <p className="text-sm font-medium">{s.name}</p>
                            <p className="text-xs text-gray-400">
                              Roll: {s.rollNumber} | Father: {s.fatherName} | Class: {s.class}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                    {showStudentDropdown && activeBusiness !== 'general' && customerResults && customerResults.length > 0 && (
                      <div className="absolute z-50 w-full bg-white border rounded-lg shadow-lg mt-1 max-h-48 overflow-y-auto">
                        {customerResults.map(c => (
                          <div
                            key={c.id}
                            onMouseDown={() => {
                              setSelectedStudent(c);
                              setStudentSearch('');
                              setShowStudentDropdown(false);
                            }}
                            className="px-3 py-2 hover:bg-blue-50 cursor-pointer border-b last:border-0"
                          >
                            <p className="text-sm font-medium">{c.name}</p>
                            <p className="text-xs text-gray-400">
                              Phone: {c.phone} {c.email ? `| ${c.email}` : ''}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {selectedStudent && (
                <div className="bg-gray-50 rounded-lg p-3 mb-3 border">
                  <p className="text-xs font-semibold text-gray-500 uppercase mb-2">
                    {activeBusiness === 'general' ? 'Student Account' : 'Customer Account'}
                  </p>
                  <div className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-500">Previous Balance:</span>
                      <span className={`font-medium ${
                        (studentBalance?.balance ?? 0) > 0 ? 'text-red-600' : 'text-green-600'
                      }`}>
                        {formatCurrency(studentBalance?.balance ?? 0, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-500">This Purchase:</span>
                      <span className="font-medium">{formatCurrency(totalAmount, currency)}</span>
                    </div>
                    <div className="border-t pt-1 flex justify-between text-sm font-bold">
                      <span>Total After Sale:</span>
                      {(() => {
                        const totalAfterSale = (studentBalance?.balance ?? 0) + totalAmount;
                        const isCredit = totalAfterSale < 0;
                        return (
                          <span className={isCredit ? 'text-green-600' : 'text-red-600'}>
                            {isCredit ? '+ ' + formatCurrency(Math.abs(totalAfterSale), currency) + ' (Credit)' : formatCurrency(totalAfterSale, currency)}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="mt-3">
                    <label className="text-xs font-medium text-gray-600">
                      Amount Paying Now ({currency})
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={amountPaying}
                      onChange={e => {
                        const value = removeLeadingZeros(e.target.value);
                        setAmountPaying(value);
                      }}
                      onFocus={e => e.target.select()}
                      placeholder="Enter amount"
                      className="w-full border rounded-lg px-3 py-2 text-sm mt-1"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span>Payment method</span>
                <select
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                  className="w-36 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500"
                >
                  {paymentMethods.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
              </div>
              {cart.length > 0 && Number(discount) >= subtotal && (
                <p className="text-xs text-amber-600 font-medium">⚠ Discount equals or exceeds subtotal. Total will be Rs 0.</p>
              )}
              <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-base font-semibold text-slate-900">
                <span>Total</span>
                <span>{formatCurrency(totalAmount, currency)}</span>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <button
              onClick={completeSale}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <CheckCircle className="h-4 w-4" />
              Complete Sale
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex w-full items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Clear cart
            </button>
          </div>
        </section>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-panel">
        <div className="flex gap-3 mb-4 items-center flex-wrap">
          <div>
            <label className="text-xs text-gray-500">From</label>
            <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}
              className="border rounded-lg px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs text-gray-500">To</label>
            <input type="date" value={toDate} onChange={e => setToDate(e.target.value)}
              className="border rounded-lg px-3 py-2 text-sm" />
          </div>
          <button onClick={() => {
            const currentDB = getDB(activeBusiness);
            Promise.all([
              currentDB.sales.toArray(),
              currentDB.students.toArray(),
              currentDB.customers.toArray()
            ]).then(([salesData, studentData, customerData]) => {
              loadSalesList(salesData, studentData, customerData);
            });
          }} className="border rounded-lg px-3 py-2 text-sm hover:bg-gray-50">
            Refresh
          </button>
          <div className="flex gap-2 ml-auto">
            <button onClick={printSalesReport}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm">
              🖨 Print Sales Report
            </button>
          </div>
        </div>

        <div className="overflow-x-auto overflow-y-auto max-h-[58vh] rounded-xl border border-slate-200">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b bg-gray-50 text-gray-600">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={isAllSalesSelected}
                    onChange={toggleSalesAll}
                    className="w-4 h-4 rounded cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {salesList?.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-gray-500">No sales found</td>
                </tr>
              ) : (
                salesList?.map((sale) => (
                  <tr key={sale.id} className={isSalesSelected(sale.id) ? 'bg-red-50' : 'border-b hover:bg-gray-50'}>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={isSalesSelected(sale.id)}
                        onChange={() => toggleSaleOne(sale.id)}
                        className="w-4 h-4 rounded cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-4 text-sm">
                      {new Date(sale.date).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="py-3 px-4 text-sm">
                      {sale.items?.length ?? 0} item(s)
                      <br />
                      <span className="text-xs text-gray-400">
                        {sale.items?.map((item) => item.productName).join(', ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-sm">{sale.studentName}</td>
                    <td className="py-3 px-4 text-sm font-medium">{formatCurrency(sale.totalAmount, currency)}</td>
                    <td className="py-3 px-4">
                      <div className="flex gap-2">
                        <button
                          onClick={() => setViewSale(sale)}
                          className="text-blue-600 text-xs border border-blue-200 px-2 py-1 rounded hover:bg-blue-50"
                        >
                          👁 View
                        </button>
                        <button
                          onClick={() => returnSale(sale)}
                          className={`text-sm rounded px-2 py-1 ${sale.returned ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed' : 'border border-red-200 text-red-600 hover:bg-red-50'}`}
                          disabled={sale.returned}
                        >
                          ↩ Return
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {viewSale && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center">
          <div className="bg-white rounded-xl p-6 w-full max-w-md">
            <h3 className="font-bold text-lg mb-4">Sale Details</h3>
            <div className="space-y-2 mb-4">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Date:</span>
                <span>{new Date(viewSale.date).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Return status:</span>
                <span className={viewSale.returned ? 'text-red-600 font-semibold' : 'text-emerald-600 font-semibold'}>
                  {viewSale.returned ? 'Returned' : 'Active'}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Customer:</span>
                <span>{viewSale.studentName}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Payment:</span>
                <span>{viewSale.paymentMethod}</span>
              </div>
            </div>
            <div className="overflow-x-auto overflow-y-auto max-h-[40vh] rounded-xl border border-slate-200 mb-4">
              <table className="w-full text-sm mb-4">
                <thead>
                  <tr className="bg-gray-50">
                    <th className="text-left p-2">Product</th>
                    <th className="text-right p-2">Qty</th>
                    <th className="text-right p-2">Price</th>
                    <th className="text-right p-2">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {viewSale.items?.map((item, i) => (
                    <tr key={i} className="border-b">
                      <td className="p-2">{item.productName}</td>
                      <td className="p-2 text-right">{item.qty}</td>
                      <td className="p-2 text-right">{formatCurrency(item.unitPrice, currency)}</td>
                      <td className="p-2 text-right">{formatCurrency(item.subtotal, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-between font-bold border-t pt-2">
              <span>Total</span>
              <span>{formatCurrency(viewSale.totalAmount, currency)}</span>
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={() => printReceipt()}
                className="flex-1 bg-blue-600 text-white py-2 rounded-lg text-sm">
                🖨 Print Receipt
              </button>
              <button
                onClick={() => {
                  if (!viewSale.returned) returnSale(viewSale);
                }}
                className={`flex-1 py-2 rounded-lg text-sm ${viewSale.returned ? 'bg-slate-100 text-slate-500 cursor-not-allowed border border-slate-200' : 'bg-red-500 text-white hover:bg-red-600'}`}
                disabled={viewSale.returned}
              >
                {viewSale.returned ? 'Already Returned' : '↩ Make Return'}
              </button>
              <button onClick={() => setViewSale(null)}
                className="flex-1 border py-2 rounded-lg text-sm">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {receiptOpen && receiptSale ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/40 px-4 py-10">
          <div className="mx-auto w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">Sale Receipt</h2>
                <p className="text-sm text-slate-500">{formatDate(receiptSale.date)}</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={printReceipt}
                  className="inline-flex items-center gap-2 rounded-2xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  <Printer className="h-4 w-4" />
                  Print Receipt
                </button>
                <button
                  onClick={() => setReceiptOpen(false)}
                  className="rounded-2xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200"
                >
                  Close
                </button>
              </div>
            </div>
            <div ref={receiptRef} className="space-y-4 rounded-3xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-800">
              <div className="space-y-2 text-center border-b border-slate-200 pb-4">
                <div>
                  <p className="text-base font-semibold">{settings?.shopName || 'Offline Shop ERP'}</p>
                  {settings?.address && (
                    <p className="text-xs text-slate-600">{settings.address}</p>
                  )}
                  {settings?.phone && (
                    <p className="text-xs text-slate-600">Ph: {settings.phone}</p>
                  )}
                </div>
                <p className="text-xs text-slate-600 pt-2">Sales Receipt</p>
                <p className="text-xs text-slate-600">{formatDate(receiptSale.date)}</p>
              </div>
              {receiptStudent && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                  {activeBusiness === 'general' ? (
                    <>
                      <p className="text-sm font-semibold text-blue-800">
                        Student: {receiptStudent.name} (Roll: {receiptStudent.rollNumber})
                      </p>
                      <p className="text-xs text-blue-600">
                        Father: {receiptStudent.fatherName} | Class: {receiptStudent.class}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-blue-800">
                        Customer: {receiptStudent.name}
                      </p>
                      <p className="text-xs text-blue-600">
                        Phone: {receiptStudent.phone} {receiptStudent.email ? `| Email: ${receiptStudent.email}` : ''}
                      </p>
                    </>
                  )}
                </div>
              )}
              <div className="space-y-2">
                {receiptSale.items.map((item) => (
                  <div key={item.productId} className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">{item.productName}</p>
                      <p className="text-sm text-slate-600">
                        {item.qty} × {formatCurrency(item.unitPrice, currency)}
                        {item.expiryDate ? ` | Expiry ${new Date(item.expiryDate).toLocaleDateString()}` : ''}
                      </p>
                    </div>
                    <p className="font-semibold">{formatCurrency(item.subtotal, currency)}</p>
                  </div>
                ))}
              </div>
              <div className="space-y-2 border-t border-slate-200 pt-3 text-sm">
                <div className="flex justify-between text-slate-700">
                  <span>Subtotal</span>
                  <span>{formatCurrency(receiptSale.items.reduce((sum, item) => sum + item.subtotal, 0), currency)}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>Discount</span>
                  <span>{formatCurrency(receiptSale.discount, currency)}</span>
                </div>
                <div className="flex justify-between text-slate-900">
                  <span>Total</span>
                  <span>{formatCurrency(receiptSale.totalAmount, currency)}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>Payment</span>
                  <span>{receiptSale.paymentMethod}</span>
                </div>
                {receiptStudent && (
                  <div className="border-t border-slate-200 pt-2 space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Previous Balance</span>
                      <span>{formatCurrency(studentBalance?.balance ?? 0, currency)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>This Purchase</span>
                      <span>+ {formatCurrency(receiptSale.totalAmount, currency)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Paid Now</span>
                      <span>- {formatCurrency(receiptAmountPaid, currency)}</span>
                    </div>
                    {(() => {
                      const newBalance = (studentBalance?.balance ?? 0) + receiptSale.totalAmount - receiptAmountPaid;
                      const isCredit = newBalance < 0;
                      return (
                        <div className={`flex justify-between font-semibold pt-1 border-t border-slate-300 mt-1 ${isCredit ? 'text-green-700' : 'text-red-700'}`}>
                          <span>{isCredit ? 'Credit Balance' : 'Balance Owed'}</span>
                          <span>{isCredit ? '+ ' + formatCurrency(Math.abs(newBalance), currency) : formatCurrency(newBalance, currency)}</span>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmClear}
        title="Clear cart"
        description="Remove all items from the cart?"
        confirmText="Clear"
        cancelText="Keep cart"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setCart([]);
          setConfirmClear(false);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${selectedSalesCount} sales records?`}
        description="This will permanently remove the selected sales records. This action cannot be undone."
        confirmText="Delete All"
        cancelText="Cancel"
        onCancel={() => setConfirmBulkDelete(false)}
        onConfirm={performBulkDeleteSales}
      />

      <ConfirmDialog
        open={confirmReturnSale}
        title="Return this sale?"
        description="Are you sure you want to return this sale and restore stock?"
        confirmText="Confirm Return"
        cancelText="Cancel"
        onCancel={() => {
          setConfirmReturnSale(false);
          setReturningSale(null);
        }}
        onConfirm={performReturnSale}
      />

      <ConfirmDialog
        open={!!returnAlreadyProcessedMessage}
        title="Sale Already Returned"
        description={returnAlreadyProcessedMessage}
        confirmText="OK"
        onConfirm={() => setReturnAlreadyProcessedMessage(null)}
      />

      <ConfirmDialog
        open={confirmFreeSale}
        title="Free Sale Confirmation"
        description="Total is Rs 0 after discount. Complete this as a free sale?"
        confirmText="Complete Sale"
        cancelText="Cancel"
        onCancel={() => setConfirmFreeSale(false)}
        onConfirm={handleConfirmFreeSale}
      />

      {returnSuccessMessage && (
        <div className="fixed bottom-4 right-4 rounded-lg bg-green-50 border border-green-200 p-4 shadow-lg">
          <p className="text-sm text-green-800">{returnSuccessMessage}</p>
        </div>
      )}

      {/* Hidden Sales Report for Printing */}
      <div ref={salesReportRef} style={{ display: 'none' }}>
        <div style={{ fontFamily: 'Arial', padding: '20px' }}>
          <h2 style={{ textAlign: 'center', marginBottom: '10px' }}>Sales Report</h2>
          <p style={{ textAlign: 'center', marginBottom: '20px' }}>
            From: {fromDate} To: {toDate}
          </p>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '20px' }}>
            <thead>
              <tr style={{ backgroundColor: '#333', color: 'white' }}>
                <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #ddd' }}>Date</th>
                <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #ddd' }}>Items</th>
                <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #ddd' }}>Customer</th>
                <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid #ddd' }}>Payment</th>
                <th style={{ padding: '8px', textAlign: 'right', borderBottom: '1px solid #ddd' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {salesList?.map((s) => (
                <tr key={s.id}>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #eee' }}>
                    {new Date(s.date).toLocaleDateString()}
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #eee' }}>
                    {s.items?.length ?? 0} item(s)
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #eee' }}>
                    {s.studentName}
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #eee' }}>
                    {s.paymentMethod}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', borderBottom: '1px solid #eee' }}>
                    {currency} {s.totalAmount.toFixed(2)}
                  </td>
                </tr>
              ))}
              <tr style={{ fontWeight: 'bold', fontSize: '14px' }}>
                <td colSpan="4" style={{ padding: '8px', textAlign: 'right', borderTop: '2px solid #333' }}>
                  TOTAL
                </td>
                <td style={{ padding: '8px', textAlign: 'right', borderTop: '2px solid #333' }}>
                  {currency} {(salesList?.reduce((s, x) => s + x.totalAmount, 0) ?? 0).toFixed(2)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <BulkDeleteBar
        selectedCount={selectedSalesCount}
        onDelete={deleteSelectedSales}
        onCancel={clearSalesSelection}
        itemLabel="sale"
        isDeleting={isDeleting}
      />
    </div>
  );
}
