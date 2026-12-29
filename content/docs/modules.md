## Open Module Manager

In Workspace, select **System → [Module Manager](/module-manager)**. Your signed-in Open Agency session supplies the credentials. You need an active local administrator account with `integrations:write`. If your session expires, sign back into Open Agency.

The standalone backend console on port 8000 still uses a separate automation key. The integrated page requires no additional key.

## Review a package

For a **local pack**, choose **Review pack** under **Available locally**. If the row says **Setup required**, expand it to see the missing configuration. A native extension runs inside the backend and must first be deployed by an operator.

For a **GitHub module**, enter a public repository URL and a trusted commit, tag or branch. Choose **Review module**. Inspect the commit, the requested tools, any data sources and dependency version ranges. Review and install missing dependencies individually, then review the parent again.

## Grant one permission

Select just one read operation and choose **Install module**. For Device Gateway, start with `list_devices`. Ask your main agent in a new turn which devices are paired. Check the returned tool ID and values against the inventory. Only the current administrator's main agent receives these grants.

## Revoke and update

Clear the permission and choose **Save permissions**. Start another turn and verify the tool has disappeared. Existing conversation history can still contain earlier results. **Disable** suspends the module. **Remove** ends this installation. Unpair devices first if you need their gateway records erased.

When updating a release or changing a mapped source, review the new contract and reselect grants. If a conflict appears, refresh the catalog and check the current version before retrying. See [Module authoring](/docs/authoring) for the portable format.
