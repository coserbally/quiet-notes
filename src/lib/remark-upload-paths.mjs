// Media paths in Markdown stay portable; add the deployment prefix at build time.
export function remarkUploadPaths({ base = '/' } = {}) {
  return tree => {
    function visit(node) {
      if ((node.type === 'image' || node.type === 'link') && typeof node.url === 'string' && node.url.startsWith('/uploads/')) {
        node.url = `${base.replace(/\/$/, '')}${node.url}`;
      }
      if (node.children) node.children.forEach(visit);
    }
    visit(tree);
  };
}
