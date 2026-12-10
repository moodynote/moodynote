import {
  searchQuerySchema,
  searchWords,
  workspaceIdSchema,
  type SearchResult,
  type WorkspaceTags,
} from '@moodynote/shared-types';
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireWorkspaceRole } from '../../common/decorators/workspace.decorators';
import { SearchRepository } from './search.repository';
import { UserRateLimit } from '../../common/rate-limit/user-rate-limit';

const SEARCH_LIMIT = { limit: 120, windowSeconds: 60 };

@ApiTags('search')
@Controller('workspaces')
export class SearchController {
  constructor(private readonly search: SearchRepository) {}

  @Get(':workspaceId/search')
  @UserRateLimit(SEARCH_LIMIT)
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'Boards and cards of a workspace matching words, tags, or both' })
  find(
    @Param('workspaceId') workspaceId: string,
    @Query() query: Record<string, string>,
  ): Promise<SearchResult> {
    const { q, tags } = searchQuerySchema.parse(query);
    return this.search.search(workspaceIdSchema.parse(workspaceId), searchWords(q), tags);
  }

  @Get(':workspaceId/tags')
  @RequireWorkspaceRole('viewer')
  @ApiOperation({ summary: 'The tags in use in a workspace, the most used first' })
  tags(@Param('workspaceId') workspaceId: string): Promise<WorkspaceTags> {
    return this.search.tags(workspaceIdSchema.parse(workspaceId));
  }
}
