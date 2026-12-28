import Icon from '../ui/Icon';
import CatalogDetailsModal from '../products/CatalogDetailsModal';
import RoleDetailsModal from '../staff/RoleDetailsModal';
import UserDetailsModal from '../staff/UserDetailsModal';
import RequestDetailsMeta from './RequestDetailsMeta';
import PendingRequestPreview from './PendingRequestPreview';

export default function ApprovalDetailsModal({ request, currentUser, users = [], roles = [], categories = [], products = [], can, onClose, actions, actionError, dependencyIssue }) {
  if (!request) return null;
  if (request.summaryOnly) return <PendingRequestPreview request={request} currentUser={currentUser} users={users} roles={roles} categories={categories} onClose={onClose} />;
  const data = request.itemData || {};
  const status = request.status === 'PENDING' ? 'PENDING_APPROVAL' : request.status === 'REJECTED' ? 'REJECTED' : 'ACTIVE';
  const requestMeta = <>
    <RequestDetailsMeta request={request} currentUser={currentUser} users={users} roles={roles} />
    {actionError && <p role="alert" className="form-validation-error feedback-error"><Icon name="alert"/>{actionError}</p>}
    {dependencyIssue && <p className="mb-4 text-xs text-amber-700">{dependencyIssue}</p>}
  </>;
  const shared = { onClose, requestMeta, footerActions: actions };
  if (request.type === 'ROLE' || request.type === 'ROLE_EDIT') {
    return <RoleDetailsModal {...shared} role={{ ...data, id: data.roleId || data.id || request.id, isSystem: false }} />;
  }
  if (request.type === 'USER') {
    return <UserDetailsModal {...shared} user={{ ...data, status, isActive: status === 'ACTIVE' }} role={roles.find(role => role.id === data.roleId)} isCurrentUser={(currentUser?.uid || currentUser?.id) === (data.uid || data.id)} />;
  }
  return <CatalogDetailsModal {...shared} item={{ type: request.type === 'CATEGORY' && data.parentId ? 'SUBCATEGORY' : request.type, data: { ...data, name: data.name || request.title, status } }} categories={categories} products={products} canViewProducts={can('products_view')} canViewCost={can('products_view_cost')} />;
}
