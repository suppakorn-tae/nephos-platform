// Mounts A11 with the users directory owner; the view renders inside the route shell.
"use client";

import { UsersView } from "./users-view";
import { useUsers } from "./use-users";

export default function AdminUsers() {
  const users = useUsers();
  return <UsersView
    page={users.page}
    navigation={users.navigation}
    isAdmin={users.isAdmin}
    loading={users.loading}
    failure={users.failure}
    pending={users.pending}
    mutationFailure={users.mutationFailure}
    onCreate={users.create}
    onEdit={users.edit}
    onResetPassword={users.resetPassword}
    onSetDisabled={users.setDisabled}
    onDelete={users.remove}
    onFilter={users.setFilter}
    onKindChange={users.setKind}
    onSortChange={users.setSort}
    onPageSize={users.setPageSize}
    onRefresh={users.refresh}
    onPreviousPage={users.previousPage}
    onNextPage={users.nextPage}
  />;
}
