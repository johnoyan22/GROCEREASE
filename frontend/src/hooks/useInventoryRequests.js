import { useCallback, useEffect, useState } from 'react';
import { getStockAdjustments, getStockReceipts } from '../services/api';
import useBackgroundRefresh from './useBackgroundRefresh';

export default function useInventoryRequests() {
  const [revision,setRevision]=useState(0), [response,setResponse]=useState(null);
  const reload = useCallback(() => setRevision(n => n + 1), []);
  useBackgroundRefresh(reload);
  useEffect(()=>{
    let active=true;const controller=new AbortController();
    Promise.all([getStockReceipts({signal:controller.signal}),getStockAdjustments({signal:controller.signal})]).then(([additions,corrections])=>{
      if(!additions.store?.store_id || additions.store.store_id!==corrections.store?.store_id || !Array.isArray(additions.receipts) || !Array.isArray(corrections.adjustments))throw new Error('Your store context changed or requests could not be read. Refresh requests.');
      if(active)setResponse({revision,store:additions.store,receipts:additions.receipts,adjustments:corrections.adjustments,error:''});
    }).catch(error=>{if(active&&error.name!=='AbortError')setResponse(current => ({
      ...(![401,403,404].includes(error.status) ? current : null), revision, error:error.message,
    }));});
    return()=>{active=false;controller.abort();};
  },[revision]);
  return {data:response,loading:!response,reload};
}
