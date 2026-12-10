import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ROUTES } from '../utils/routes';

export function useScrollToSection() {
  const location = useLocation();
  const navigate = useNavigate();

  const scrollToSection = useCallback(
    (sectionId: string) => {
      const performScroll = () => {
        const element = document.getElementById(sectionId);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };

      if (location.pathname !== ROUTES.HOME) {
        navigate(ROUTES.HOME);
        window.setTimeout(performScroll, 80);
      } else {
        performScroll();
      }
    },
    [location.pathname, navigate],
  );

  return { scrollToSection };
}
