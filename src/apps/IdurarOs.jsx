import { lazy, Suspense, useEffect } from 'react';

import { useDispatch, useSelector } from 'react-redux';
import { selectAuth } from '@/redux/auth/selectors';
import { restoreSession } from '@/redux/auth/actions';
import { AppContextProvider } from '@/context/appContext';
import PageLoader from '@/components/PageLoader';
import AuthRouter from '@/router/AuthRouter';

const ErpApp = lazy(() => import('./ErpApp'));

const DefaultApp = () => (
  <AppContextProvider>
    <Suspense fallback={<PageLoader />}>
      <ErpApp />
    </Suspense>
  </AppContextProvider>
);

export default function IdurarOs() {
  const dispatch = useDispatch();
  const { isLoggedIn, isReady } = useSelector(selectAuth);

  useEffect(() => {
    dispatch(restoreSession());
  }, [dispatch]);

  if (!isReady) {
    return <PageLoader />;
  }

  if (!isLoggedIn) {
    return <AuthRouter />;
  }

  return <DefaultApp />;
}
