export function resolveMockRole(value) {
  switch (value) {
    case 'employee':
      return 'Employee';
    case 'owner':
      return 'Owner';
    default:
      return null;
  }
}
