import React from 'react';

import AgentAvatarIcon from '../agent/AgentAvatarIcon';

const DefaultAgentIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <AgentAvatarIcon inheritColor className={className} iconClassName={className} />
);

export default DefaultAgentIcon;
