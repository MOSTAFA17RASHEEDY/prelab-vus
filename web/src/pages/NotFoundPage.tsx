import { ButtonLink, PageTitle } from "../components/ui";

export function NotFoundPage() {
  return (
    <div>
      <PageTitle eyebrow="404" title="Page not found" />
      <ButtonLink to="/" variant="secondary">
        Foresay
      </ButtonLink>
    </div>
  );
}
